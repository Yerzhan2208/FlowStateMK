import { createStore, initialState } from './core/store.js';
import { createCommandBus } from './core/commands.js';
import { registerTimerCommands } from './core/timerCommands.js';
import { registerAppCommands } from './core/appCommands.js';
import { startClock } from './core/clock.js';
import { draftFrom } from './core/session.js';
import { createSignals } from './core/signals.js';
import { createPersistence, KEYS, prefsFrom, activeFrom, restoreActive } from './core/persistence.js';
import { isRunning } from './core/timer.js';
import { attachKeyboard } from './input/keyboard.js';
import { createGestureController } from './input/hand/gestureController.js';
import { createDevices } from './input/devices.js';
import { createVoiceController } from './input/voice/voiceController.js';
import { createPresenceController } from './input/presence/presence.js';
import { mountMenuBar } from './ui/menuBar.js';
import { mountFocusScreen } from './ui/screens/focus.js';
import { mountStartScreen } from './ui/screens/start.js';
import { mountSummaryScreen } from './ui/screens/summary.js';
import { mountTutorialScreen } from './ui/screens/tutorial.js';
import { mountWelcomeScreen } from './ui/screens/welcome.js';
import { mountOverlays } from './ui/overlays.js';
import { mountVolumeOverlay } from './ui/volumeOverlay.js';
import { createCompactMode } from './ui/compact.js';
import { mountGestureDebug } from './ui/gestureDebug.js';
import { createAudioEngine } from './audio/engine.js';
import { attachSound } from './audio/soundController.js';

const SCREENS = {
  welcome: mountWelcomeScreen,
  tutorial: mountTutorialScreen,
  start: mountStartScreen,
  focus: mountFocusScreen,
  summary: mountSummaryScreen,
};

/** Commands worth a line in the session log (the Summary narrative reads them). */
const LOGGED = new Set(['togglePause', 'addFiveMinutes', 'switchToBreak', 'switchToFocus', 'skipBreak', 'parkThought']);

/** How often a running session is written to storage (also written on every real change). */
const ACTIVE_SAVE_MS = 5000;

/**
 * Builds the app into the given document. Separate from main.js so tests
 * can mount it in jsdom with a fake clock, fake storage and fake devices.
 *
 * options.devices: false disables camera/mic integration (tests).
 */
export function createApp(doc = document, {
  now = () => Date.now(),
  storage,
  effects: fakeEffects,
  audio,
  devices: useDevices = true,
  speechFactory, // tests pass a fake recogniser
} = {}) {
  const win = doc.defaultView ?? window;
  const persist = createPersistence(storage);
  const prefs = persist.read(KEYS.prefs, null);
  const store = createStore(loadState(persist, prefs, now()));

  // Side effects commands may trigger. Filled in below once devices exist.
  const effects = fakeEffects ?? browserEffects(doc);
  const bus = createCommandBus(store, { now, effects });
  registerTimerCommands(bus);
  registerAppCommands(bus);

  const signals = createSignals();
  const cleanups = [];

  // ---------- inputs ----------
  const gestures = createGestureController({ bus, store });
  cleanups.push(gestures.onGesture((e) => signals.emit(e)));

  const voice = createVoiceController({ store, bus, signals, win, speechFactory });
  const presence = createPresenceController({ store, bus });
  const devices = useDevices
    ? createDevices({
        store,
        win,
        gestures,
        extensions: {
          enableMic: () => voice.enable(),
          startPresence: (deps) => presence.startDetection(deps),
        },
      })
    : null;
  if (!fakeEffects) {
    effects.toggleCamera = () => devices?.toggleCamera();
    effects.toggleMic = () => voice.toggle();
  }

  // Log the route of session commands for the Summary ("paused 3 times by palm gesture").
  cleanups.push(bus.onDispatch((event, state) => {
    if (!LOGGED.has(event.name) || !state.session) return;
    if (event.name === 'parkThought' && event.args.text == null) return; // only opened the field
    store.setState((s) => ({
      log: [...s.log, {
        type: 'command',
        name: event.name,
        source: event.source,
        at: event.at,
        sprint: s.timer.sprintIndex,
        paused: s.timer.paused,
      }],
    }));
  }));

  // Informative feedback (Golden Rule 3): a short toast when a command's
  // result is not visible on the current screen (e.g. volume keys on Start
  // Session, Presence chosen from a menu that has just closed).
  cleanups.push(bus.onDispatch((event, s) => {
    const text = feedbackText(event, s);
    if (text) store.setState((st) => ({ ui: { ...st.ui, toast: { text, at: event.at } } }));
  }));

  // ---------- theme ----------
  const html = doc.documentElement;
  const applyTheme = (s) => {
    html.dataset.screen = s.screen;
    html.dataset.phase = s.screen === 'focus' && s.timer.phase === 'break' ? 'break' : 'focus';
    html.dataset.glow = s.view.glow ? 'on' : 'off';
    html.dataset.compact = s.view.compact && s.view.compactWhere === 'window' ? 'window' : 'off';
  };
  applyTheme(store.getState());
  cleanups.push(store.subscribe(applyTheme));

  // ---------- UI ----------
  const ctx = { store, bus, now, signals, devices, gestures };
  cleanups.push(mountMenuBar(doc.getElementById('menu-root'), ctx));
  const overlayRoot = doc.getElementById('overlay-root');
  cleanups.push(mountOverlays(overlayRoot, ctx));
  const volumeRoot = doc.createElement('div');
  overlayRoot.append(volumeRoot);
  cleanups.push(mountVolumeOverlay(volumeRoot, ctx));
  cleanups.push(mountGestureDebug(overlayRoot, ctx));
  // ?debug in the URL opens the gesture debug panel straight away.
  if (new URLSearchParams(win.location?.search ?? '').has('debug')) {
    store.setState((s) => ({ ui: { ...s.ui, debug: true } }));
  }

  // Screen router: one screen mounted at a time.
  const screenRoot = doc.getElementById('screen-root');
  let unmountScreen = null;
  let mounted = null;
  const route = (screen) => {
    if (screen === mounted) return;
    unmountScreen?.();
    mounted = screen;
    unmountScreen = (SCREENS[screen] ?? mountStartScreen)(screenRoot, ctx);
  };
  route(store.getState().screen);
  cleanups.push(store.subscribe((s) => s.screen, route));
  cleanups.push(() => unmountScreen?.());

  cleanups.push(attachKeyboard(win, bus, store));

  // Full screen follows the browser (also when the user leaves with Esc).
  const onFullscreen = () => {
    const on = Boolean(doc.fullscreenElement);
    store.setState((s) => ({ view: { ...s.view, fullscreen: on } }));
  };
  doc.addEventListener('fullscreenchange', onFullscreen);
  cleanups.push(() => doc.removeEventListener('fullscreenchange', onFullscreen));

  // ---------- persistence ----------
  const savePrefs = () => persist.write(KEYS.prefs, prefsFrom(store.getState()));
  for (const sel of [(s) => s.sound, (s) => s.view, (s) => s.draft, (s) => s.setupDone, (s) => s.devices]) {
    cleanups.push(store.subscribe(sel, savePrefs));
  }
  cleanups.push(store.subscribe((s) => s.history, (history) => persist.write(KEYS.history, history)));
  cleanups.push(store.subscribe((s) => s.thoughts, (thoughts) => persist.write(KEYS.thoughts, thoughts)));
  const saveActive = () => persist.write(KEYS.active, activeFrom(store.getState(), now()));
  cleanups.push(store.subscribe((s) => s.timer, saveActive));
  cleanups.push(store.subscribe((s) => s.session, saveActive));
  cleanups.push(store.subscribe((s) => s.log, saveActive));
  const activeTimer = setInterval(() => {
    if (store.getState().session) saveActive();
  }, ACTIVE_SAVE_MS);
  cleanups.push(() => clearInterval(activeTimer));
  win.addEventListener('pagehide', saveActive);
  cleanups.push(() => win.removeEventListener('pagehide', saveActive));

  // ---------- sound + clock ----------
  const engine = audio ?? createAudioEngine();
  cleanups.push(attachSound(store, engine, { now, target: win }));
  const clock = startClock(store, { now });
  cleanups.push(clock);

  // Compact mode: PiP window (or in-window card) driving clock + detection while open.
  const compact = createCompactMode({ store, bus, doc, scheduler: devices?.scheduler, clock });
  if (!fakeEffects) effects.toggleCompact = () => compact.toggle();
  cleanups.push(() => compact.destroy());

  // Devices the user turned on last time restart without a prompt.
  devices?.restore(prefs?.devices);
  cleanups.push(() => devices?.disableCamera());
  cleanups.push(() => voice.disable());

  return {
    engine,
    store,
    bus,
    signals,
    gestures,
    voice,
    presence,
    compact,
    devices,
    destroy: () => cleanups.forEach((fn) => fn && fn()),
  };
}

/** Initial state from storage. Returning users open on Start Session (report 4.1). */
function loadState(persist, prefs, now) {
  const base = initialState(now);
  const history = asArray(persist.read(KEYS.history, []));
  const thoughts = asArray(persist.read(KEYS.thoughts, []));

  const state = {
    ...base,
    history,
    thoughts,
    setupDone: Boolean(prefs?.setupDone || history.length),
    sound: { ...base.sound, ...prefs?.sound },
    view: { ...base.view, ...prefs?.view },
    draft: prefs?.draft ? { ...base.draft, ...prefs.draft, options: { ...base.draft.options, ...prefs.draft.options } } : draftFrom(history),
  };
  // First visit: the 3-step setup (Welcome → Tutorial → Start). Returning users open on Start Session.
  state.screen = state.setupDone ? 'start' : 'welcome';

  // A session that was running when the page closed comes back on the Focus screen.
  const active = restoreActive(persist.read(KEYS.active, null), now);
  if (active && isRunning(active.timer)) {
    return { ...state, session: active.session, timer: active.timer, log: active.log ?? [], screen: 'focus' };
  }
  return state;
}

const SOUND_NAMES = { brown: 'Brown noise', rain: 'Rainfall', pink: 'Pink noise', binaural: 'Binaural beats', none: 'No sound' };

/** Toast text for commands whose effect is not visible on the current screen, else null. */
export function feedbackText(event, s) {
  const onFocus = s.screen === 'focus' && !s.view.compact;
  switch (event.name) {
    case 'volumeUp':
    case 'volumeDown':
    case 'mute':
      return onFocus ? null : s.sound.muted ? 'Sound muted' : `Volume ${s.sound.volume}%`;
    case 'selectSound':
      return onFocus ? null : `Sound: ${SOUND_NAMES[s.sound.id]}`;
    case 'toggleHints':
      return onFocus && s.timer.phase !== 'break' ? null : `Gesture hints ${s.view.hints ? 'on' : 'off'}`;
    case 'toggleGlow':
      return onFocus ? null : `Screen glow ${s.view.glow ? 'on' : 'off'}`;
    case 'setTrackingHand':
      return s.view.hand === 'either' ? 'Tracking either hand' : `Tracking your ${s.view.hand} hand`;
    case 'setPalmHold':
      return `Palm hold: ${s.view.palmHoldMs / 1000} s`;
    case 'setPresence':
      return s.view.presence === 'off' ? 'Presence: off' : `Presence: pause after ${s.view.presence === 120 ? '2 min' : '60 s'} away`;
    case 'setSprintLength':
      if (event.args.minutes == null) return null;
      return s.session ? `Sprint length ${s.session.sprintMin} min from the next sprint` : null;
    default:
      return null;
  }
}

function asArray(v) {
  return Array.isArray(v) ? v : [];
}

/** Real browser side effects; tests pass fakes instead. */
function browserEffects(doc) {
  const win = doc.defaultView;
  return {
    copyText(text) {
      if (win.navigator.clipboard?.writeText) return win.navigator.clipboard.writeText(text);
      // Fallback for insecure contexts: a hidden textarea + execCommand.
      const area = doc.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      doc.body.append(area);
      area.select();
      try {
        doc.execCommand('copy');
      } finally {
        area.remove();
      }
      return Promise.resolve();
    },
    async toggleFullscreen() {
      try {
        if (doc.fullscreenElement) {
          win.navigator.keyboard?.unlock?.();
          await doc.exitFullscreen();
        } else {
          await doc.documentElement.requestFullscreen();
          // In full screen, Keyboard Lock lets the page receive Ctrl+N
          // (reserved by Chrome otherwise). Esc still leaves full screen.
          await win.navigator.keyboard?.lock?.(['KeyN']).catch(() => {});
        }
      } catch {
        /* not allowed (no user gesture, or blocked): ignore */
      }
    },
  };
}
