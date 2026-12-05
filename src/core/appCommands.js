/**
 * Session, sound, thoughts, view and help commands (menu map, fig 4.2).
 *
 * Commands whose menu label ends in "…" open a dialog first. The dialog's
 * confirm button dispatches the same command with { confirmed: true } (or
 * the value it collected), so every route ends in the same command.
 *
 * Side effects that are not state (clipboard, full screen) go through
 * ctx.effects, which the app provides and tests can fake.
 */
import * as T from './timer.js';
import { startSessionState, finishSessionState, sessionThoughts, newId } from './session.js';
import { config } from '../config.js';
import { PALM_HOLD_OPTIONS } from './display.js';

const running = (s) => Boolean(s.session) && T.isRunning(s.timer);
const overlay = (s, value) => ({ ui: { ...s.ui, overlay: value, menu: null } });
const toast = (s, text, now) => ({ ui: { ...s.ui, toast: { text, at: now } } });

export const SPRINT_LIMITS = Object.freeze({ min: 5, max: 120 });
export const SPRINTS_LIMITS = Object.freeze({ min: 1, max: 8 });

/** Thoughts the current screen is about: the running session, or the one on the Summary. */
export function contextThoughts(s) {
  const id = s.session?.id ?? (s.screen === 'summary' ? s.lastSummaryId : null);
  return id ? sessionThoughts(s.thoughts, id) : [];
}

export function registerAppCommands(bus) {
  // ---------- Session ----------
  bus.register({
    name: 'startSession',
    label: 'Start focusing',
    enabled: (s) => !running(s),
    run: (s, args, ctx) => startSessionState(s, { ...s.draft, ...args }, ctx.now()),
  });

  bus.register({
    name: 'updateDraft',
    label: 'Edit new session',
    run: (s, changes) => {
      const draft = { ...s.draft, ...changes, options: { ...s.draft.options, ...changes.options } };
      draft.sprints = Math.min(SPRINTS_LIMITS.max, Math.max(SPRINTS_LIMITS.min, draft.sprints));
      return { draft };
    },
  });

  bus.register({
    name: 'setSprintLength',
    label: 'Sprint length',
    run: (s, { minutes, custom }) => {
      if (minutes == null) return custom ? overlay(s, { type: 'customLength' }) : null;
      const m = Math.round(Math.min(SPRINT_LIMITS.max, Math.max(SPRINT_LIMITS.min, Number(minutes))));
      if (!Number.isFinite(m)) return null;
      // Applies to the sprints still to come; the one running keeps its length.
      return {
        draft: { ...s.draft, sprintMin: m },
        ...(s.session ? { session: { ...s.session, sprintMin: m } } : {}),
        ui: { ...s.ui, overlay: null, menu: null },
      };
    },
  });

  bus.register({
    name: 'startNewSession',
    label: 'Start new session…',
    key: 'Ctrl+N',
    enabled: (s) => s.screen !== 'start',
    run: (s, { confirmed }, ctx) => {
      if (running(s) && !confirmed) return overlay(s, { type: 'confirm', kind: 'newSession' });
      if (running(s)) {
        const now = ctx.now();
        const { timer, events } = T.end(s.timer, now);
        return finishSessionState(s, timer, events, now, 'start');
      }
      return { screen: 'start', ui: { ...s.ui, overlay: null, menu: null } };
    },
  });

  bus.register({
    name: 'endSession',
    label: 'End session…',
    key: 'Ctrl+E',
    enabled: running,
    run: (s, { confirmed }, ctx) => {
      if (!confirmed) return overlay(s, { type: 'confirm', kind: 'endSession' });
      const now = ctx.now();
      const { timer, events } = T.end(s.timer, now);
      return finishSessionState(s, timer, events, now, 'summary');
    },
  });

  bus.register({
    name: 'goToStart',
    label: 'Done for now',
    enabled: (s) => !running(s),
    run: (s) => ({ screen: 'start', ui: { ...s.ui, overlay: null, menu: null } }),
  });

  // ---------- Sound ----------
  bus.register({
    name: 'selectSound',
    label: 'Sound',
    run: (s, { id }) => {
      if (!['brown', 'rain', 'pink', 'binaural', 'none'].includes(id)) return null;
      return {
        sound: { ...s.sound, id },
        draft: { ...s.draft, sound: id },
        ...(s.session ? { session: { ...s.session, sound: id } } : {}),
      };
    },
  });

  const setVolume = (s, value) => ({
    sound: { ...s.sound, volume: Math.round(Math.min(100, Math.max(0, value))), muted: false },
  });
  bus.register({ name: 'setVolume', label: 'Volume', run: (s, { value }) => setVolume(s, Number(value)) });
  bus.register({
    name: 'volumeUp',
    label: 'Volume up',
    key: '↑',
    run: (s) => setVolume(s, (s.sound.muted ? 0 : s.sound.volume) + config.sound.volumeStep),
  });
  bus.register({
    name: 'volumeDown',
    label: 'Volume down',
    key: '↓',
    run: (s) => setVolume(s, s.sound.volume - config.sound.volumeStep),
  });
  bus.register({
    name: 'mute',
    label: 'Mute',
    key: 'M',
    run: (s) => ({ sound: { ...s.sound, muted: !s.sound.muted } }),
  });

  // ---------- Thoughts ----------
  bus.register({
    name: 'parkThought',
    label: 'Park a thought…',
    key: 'T',
    enabled: running,
    run: (s, { text, via }, ctx) => {
      if (text == null) return overlay(s, { type: 'thoughtField' });
      const clean = String(text).trim();
      if (!clean) return overlay(s, null);
      const now = ctx.now();
      const thought = {
        id: newId('t', now),
        text: clean,
        createdAt: now,
        sessionId: s.session.id,
        sprintIndex: s.timer.sprintIndex,
        source: via ?? null,
        done: false,
      };
      return { thoughts: [thought, ...s.thoughts], ...overlay(s, null) };
    },
  });

  // Undo / Edit in the voice capsule (report 4.11: permit easy reversal of actions).
  bus.register({
    name: 'undoThought',
    label: 'Undo',
    run: (s, { id }, ctx) => ({
      thoughts: s.thoughts.filter((t) => t.id !== id),
      ui: { ...s.ui, capsule: null, toast: { text: 'Thought removed', at: ctx.now() } },
    }),
  });
  bus.register({
    name: 'editThought',
    label: 'Edit',
    run: (s, { id, text }) => {
      const thought = s.thoughts.find((t) => t.id === id);
      if (!thought) return null;
      if (text == null) return { ui: { ...s.ui, capsule: null, overlay: { type: 'thoughtField', editId: id, text: thought.text }, menu: null } };
      const clean = String(text).trim();
      if (!clean) return overlay(s, null);
      return { thoughts: s.thoughts.map((t) => (t.id === id ? { ...t, text: clean } : t)), ...overlay(s, null) };
    },
  });
  bus.register({
    name: 'dismissCapsule',
    label: 'Dismiss',
    run: (s) => ({ ui: { ...s.ui, capsule: null } }),
  });

  bus.register({
    name: 'showThoughts',
    label: 'Show all',
    key: 'L',
    enabled: running,
    run: (s) => overlay(s, s.ui.overlay?.type === 'thoughtsList' ? null : { type: 'thoughtsList' }),
  });

  bus.register({
    name: 'toggleThoughtDone',
    label: 'Mark thought done',
    run: (s, { id }) => ({ thoughts: s.thoughts.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }),
  });

  bus.register({
    name: 'copyAll',
    label: 'Copy all',
    key: 'Ctrl+C',
    enabled: (s) => contextThoughts(s).length > 0,
    run: (s, _args, ctx) => {
      const list = contextThoughts(s);
      const ok = ctx.effects?.copyText?.(list.map((t) => t.text).join('\n'));
      Promise.resolve(ok).catch(() => {});
      const n = list.length;
      return toast(s, `Copied ${n} ${n === 1 ? 'thought' : 'thoughts'}`, ctx.now());
    },
  });

  bus.register({
    name: 'clearDone',
    label: 'Clear done',
    enabled: (s) => contextThoughts(s).some((t) => t.done),
    run: (s, _args, ctx) => {
      const ids = new Set(contextThoughts(s).filter((t) => t.done).map((t) => t.id));
      return {
        thoughts: s.thoughts.filter((t) => !ids.has(t.id)),
        ...toast(s, `Cleared ${ids.size} done`, ctx.now()),
      };
    },
  });

  // ---------- View ----------
  bus.register({
    name: 'toggleCompact',
    label: 'Compact mode',
    key: 'C',
    enabled: (s) => running(s) || s.view.compact,
    run: (_s, _args, ctx) => {
      // Opening a Picture-in-Picture window needs this user gesture, so the
      // effect runs synchronously here; view.compact follows what it did.
      ctx.effects?.toggleCompact?.();
      return null;
    },
  });

  bus.register({
    name: 'toggleFullscreen',
    label: 'Full screen',
    key: 'F11',
    run: (_s, _args, ctx) => {
      ctx.effects?.toggleFullscreen?.();
      return null; // view.fullscreen follows the browser's fullscreenchange event
    },
  });

  bus.register({
    name: 'toggleHints',
    label: 'Gesture hints',
    key: 'H',
    run: (s) => ({ view: { ...s.view, hints: !s.view.hints } }),
  });

  bus.register({
    name: 'toggleGlow',
    label: 'Screen glow',
    key: 'G',
    run: (s) => ({ view: { ...s.view, glow: !s.view.glow } }),
  });

  bus.register({
    name: 'setPresence',
    label: 'Presence',
    run: (s, { value }) => {
      if (![60, 120, 'off'].includes(value)) return null;
      return { view: { ...s.view, presence: value } };
    },
  });

  // Tracking hand (report 5.2 / 6.5f), chosen in the Gesture Tutorial.
  bus.register({
    name: 'setTrackingHand',
    label: 'Tracking hand',
    run: (s, { hand }) => {
      if (!['right', 'left', 'either'].includes(hand)) return null;
      return { view: { ...s.view, hand } };
    },
  });

  // Palm-hold time (report Table 7 "1.0 s (adjustable)", 6.5f), chosen in the Gesture Tutorial.
  bus.register({
    name: 'setPalmHold',
    label: 'Palm hold time',
    run: (s, { ms }) => {
      if (!PALM_HOLD_OPTIONS.includes(ms)) return null;
      return { view: { ...s.view, palmHoldMs: ms } };
    },
  });

  // ---------- Help ----------
  const help = (name, label, section, key) =>
    bus.register({ name, label, key, run: (s) => overlay(s, { type: 'help', section }) });
  help('gestureGuide', 'Gesture guide', 'gestures', '?');
  help('voiceCommands', 'Voice commands', 'voice');
  help('cameraTips', 'Camera tips', 'camera');

  bus.register({
    name: 'replayTutorial',
    label: 'Replay tutorial',
    enabled: (s) => s.screen !== 'tutorial',
    run: (s) => ({ screen: 'tutorial', ui: { ...s.ui, overlay: null, menu: null, returnTo: s.screen } }),
  });

  bus.register({
    name: 'skipSetup',
    label: 'Skip, I’ll use keyboard and touch',
    run: (s) => ({ screen: 'start', setupDone: true, ui: { ...s.ui, returnTo: null } }),
  });

  bus.register({
    name: 'finishTutorial',
    label: 'Continue',
    run: (s) => ({
      screen: s.ui.returnTo && s.ui.returnTo !== 'welcome' && s.ui.returnTo !== 'tutorial' ? s.ui.returnTo : 'start',
      setupDone: true,
      ui: { ...s.ui, returnTo: null },
    }),
  });

  bus.register({
    name: 'tutorialBack',
    label: 'Back',
    run: (s) => ({ screen: s.ui.returnTo ?? (s.setupDone ? 'start' : 'welcome'), ui: { ...s.ui, returnTo: null } }),
  });

  // ---------- Devices ----------
  bus.register({
    name: 'toggleCamera',
    label: 'Camera',
    enabled: (s) => s.devices.camera !== 'unsupported',
    run: (_s, _args, ctx) => {
      ctx.effects?.toggleCamera?.();
      return null; // state.devices follows what the camera actually does
    },
  });

  bus.register({
    name: 'toggleMic',
    label: 'Microphone',
    enabled: (s) => s.devices.mic !== 'unsupported',
    run: (_s, _args, ctx) => {
      ctx.effects?.toggleMic?.();
      return null;
    },
  });

  // ---------- UI ----------
  bus.register({
    name: 'openMenu',
    label: 'Open menu',
    key: 'Alt',
    enabled: (s) => s.screen === 'start' || s.screen === 'focus',
    // Alt (no index) toggles the first menu. A title click toggles its menu.
    // { index, force: true } switches menus while one is open (hover, ← →).
    run: (s, { index, force }) => {
      let menu;
      if (index == null) menu = s.ui.menu == null ? 0 : null;
      else if (force) menu = index;
      else menu = s.ui.menu === index ? null : index;
      return { ui: { ...s.ui, menu, overlay: null } };
    },
  });
  bus.register({ name: 'closeMenu', label: 'Close menu', run: (s) => ({ ui: { ...s.ui, menu: null } }) });

  // Developer tool (not in the report's menus): floating camera + classifier readout.
  bus.register({
    name: 'toggleGestureDebug',
    label: 'Gesture debug',
    key: '`',
    run: (s) => ({ ui: { ...s.ui, debug: !s.ui.debug } }),
  });
  bus.register({ name: 'closeOverlay', label: 'Close', run: (s) => overlay(s, null) });
}
