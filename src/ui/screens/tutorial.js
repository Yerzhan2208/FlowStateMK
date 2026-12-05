/**
 * Gesture Tutorial (report 4.6, fig 4.5, F2-Tutorial.html). Step 2 of setup.
 * The camera view on the left draws the hand landmarks over a dotted target
 * pose; a percentage ring fills while the palm is held. Each gesture on the
 * right is ticked once it is recognised, then the voice step. The user also
 * chooses the tracking hand here: right, left or either (report 5.2).
 */
import { h, setText, setChildren } from '../dom.js';
import { icons } from '../icons.js';
import { mountCameraView } from '../cameraView.js';
import { PALM_HOLD_OPTIONS, formatHold } from '../../core/display.js';

const CHECK =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';

const STEPS = [
  {
    id: 'swipe',
    title: 'Swipe left or right',
    what: 'Switch between focus and break',
    doTitle: 'Swipe your hand left or right',
    doHint: 'Move your open hand quickly across the camera view',
  },
  {
    id: 'palm',
    title: 'Open palm',
    what: 'Pause or resume your session',
    doTitle: 'Hold your open palm toward the camera',
    doHint: (s) => `Line your hand up with the dotted outline and keep it still for ${formatHold(s.view.palmHoldMs)}`,
  },
  {
    id: 'volume',
    title: 'Raise or lower your wrist',
    what: 'Turn the soundscape up or down',
    doTitle: 'Raise your open hand to the side of the frame',
    doHint: 'Move your wrist up or down, then close your hand to lock the level',
  },
];

export function mountTutorialScreen(root, { store, bus, signals, devices, gestures }) {
  const send = (name, args = {}) => bus.dispatch(name, args, { source: 'pointer' });
  const done = new Set();

  // ---------- left: camera ----------
  const camHost = h('div', { class: 'tut__canvas', 'aria-hidden': 'true' });
  const camChipText = h('span');
  const camChipDot = h('span', { class: 'tut__dot' });
  const camChip = h('div', { class: 'tut__chip', role: 'status' }, camChipDot, camChipText);
  const camOffTitle = h('div', { class: 'tut__off-title' });
  const camOffText = h('div', { class: 'tut__off-text' });
  const camOnBtn = h('button', { type: 'button', class: 'btn-primary' }, 'Turn on camera');
  camOnBtn.addEventListener('click', () => send('toggleCamera'));
  const camOff = h('div', { class: 'tut__off' }, camOffTitle, camOffText, camOnBtn);

  const doTitle = h('div', { class: 'tut__do-title' });
  const doHint = h('div', { class: 'tut__do-hint' });
  const ringArc = svgRing();
  const ringPct = h('div', { class: 'tut__pct' });
  const doCard = h('div', { class: 'tut__do', 'aria-live': 'polite' },
    h('div', { class: 'tut__do-text' }, doTitle, doHint),
    h('div', { class: 'tut__ring' }, ringArc.svg, ringPct),
  );
  const camera = h('section', { class: 'tut__camera', 'aria-label': 'Camera view' }, camHost, camChip, camOff, doCard);

  // ---------- right: steps ----------
  const stepEls = STEPS.map((s, i) => {
    const badge = h('div', { class: 'tut__badge' });
    const el = h('div', { class: 'tut__step' }, badge,
      h('div', {}, h('div', { class: 'tut__step-title' }, s.title), h('div', { class: 'tut__step-what' }, s.what)));
    return { ...s, i, el, badge };
  });
  const voiceBadge = h('div', { class: 'tut__badge' });
  const voiceStep = h('div', { class: 'tut__step tut__step--voice' }, voiceBadge,
    h('div', {}, h('div', { class: 'tut__step-title' }, 'Then try your voice'), h('div', { class: 'tut__step-what' }, 'Say “Sudden thought: test”')));
  const micBtn = h('button', { type: 'button', class: 'linklike tut__mic' }, 'Turn on microphone');
  micBtn.addEventListener('click', () => send('toggleMic'));

  // Personal settings (report 5.2 / Table 7 / 6.5f): tracking hand and palm-hold time.
  const radioGroup = (name, title, options, command, argName) => {
    const items = options.map(([value, text]) => {
      const input = h('input', { type: 'radio', name, value: String(value) });
      input.addEventListener('change', () => send(command, { [argName]: value }));
      return { value, input, label: h('label', { class: 'choice' }, input, text) };
    });
    const el = h('fieldset', { class: 'tut__hand' },
      h('legend', { class: 'tut__hand-title' }, title),
      h('div', { class: 'tut__hand-row' }, items.map((r) => r.label)),
    );
    const sync = (current) => {
      for (const r of items) {
        r.input.checked = current === r.value;
        r.label.classList.toggle('is-checked', r.input.checked);
      }
    };
    return { el, sync };
  };
  const handPick = radioGroup('trackHand', 'Hand to track',
    [['either', 'Either'], ['right', 'Right'], ['left', 'Left']], 'setTrackingHand', 'hand');
  const holdPick = radioGroup('palmHold', 'Palm hold',
    PALM_HOLD_OPTIONS.map((ms) => [ms, formatHold(ms)]), 'setPalmHold', 'ms');

  const back = h('button', { type: 'button', class: 'linklike tut__back' }, 'Back');
  back.addEventListener('click', () => send('tutorialBack'));
  const next = h('button', { type: 'button', class: 'btn-outline btn-outline--md' }, 'Skip tutorial');
  next.addEventListener('click', () => send('finishTutorial'));

  const screen = h('div', { class: 'tutorial-screen' },
    camera,
    h('aside', { class: 'tut__side' },
      h('div', {},
        h('div', { class: 'eyebrow eyebrow--accent' }, 'Setup · step 2 of 3 · Gestures'),
        h('h1', { class: 'start__title' }, 'Learn the gestures'),
      ),
      stepEls.map((s) => s.el),
      voiceStep,
      micBtn,
      h('div', { class: 'tut__settings' }, handPick.el, holdPick.el),
      h('div', { class: 'tut__tips' },
        h('div', { class: 'tut__tips-title' }, 'For reliable tracking'),
        h('div', {}, 'Light from the front, not behind you'),
        h('div', {}, 'Keep your whole hand inside the frame'),
        h('div', {}, 'A plain background works best'),
      ),
      h('div', { class: 'tut__nav' }, back, next),
    ),
  );
  root.replaceChildren(screen);

  // ---------- camera view lifecycle ----------
  let removeView = null;
  let viewWanted = false;
  function syncView(on) {
    if (on === viewWanted) return;
    viewWanted = on;
    if (on) {
      const rect = camHost.getBoundingClientRect();
      mountCameraView(camHost, {
        width: Math.max(320, Math.round(rect.width || 740)),
        height: Math.max(240, Math.round(rect.height || 720)),
        getVideo: () => devices?.video,
        getFrame: () => gestures?.lastHand,
        target: true,
      }).then((remove) => {
        if (viewWanted) removeView = remove;
        else remove();
      }).catch(() => {});
    } else {
      removeView?.();
      removeView = null;
    }
  }

  // ---------- recognition ----------
  const offSignals = signals.on((e) => {
    if (e.type === 'swipe') done.add('swipe');
    if (e.type === 'palm') done.add('palm');
    if (e.type === 'volumeLocked') done.add('volume');
    if (e.type === 'phrase' && e.kind === 'thought') done.add('voice');
    render(store.getState());
  });

  function render(state) {
    const cam = state.devices.camera;
    const on = cam === 'on';
    syncView(on);
    camOff.hidden = on;
    doCard.hidden = !on;
    camOnBtn.hidden = cam === 'starting' || cam === 'unsupported';
    if (cam === 'denied') {
      setText(camOffTitle, 'Camera blocked');
      setText(camOffText, 'Allow the camera for this site in the browser’s address bar, or skip: every command also works by keyboard and pointer.');
      setText(camOnBtn, 'Try again');
    } else if (cam === 'starting') {
      setText(camOffTitle, 'Starting the camera…');
      setText(camOffText, 'Loading the hand model can take a few seconds the first time.');
    } else if (cam === 'unsupported') {
      setText(camOffTitle, 'No camera available');
      setText(camOffText, 'This browser cannot use a camera. You can skip and use the keyboard.');
    } else if (cam === 'error') {
      setText(camOffTitle, 'The camera did not start');
      setText(camOffText, 'Another app may be using it. Close it and try again, or skip.');
      setText(camOnBtn, 'Try again');
    } else {
      setText(camOffTitle, 'The camera is off');
      setText(camOffText, 'Video stays on this device. It is only used to read your hand.');
      setText(camOnBtn, 'Turn on camera');
    }

    const handSeen = state.status.hand === 'found' || state.status.hand === 'tracking';
    camChipDot.classList.toggle('is-on', on && handSeen);
    setText(camChipText, !on ? 'Camera off' : handSeen ? 'Camera · hand found' : 'Camera · looking for your hand');

    const current = STEPS.find((s) => !done.has(s.id));
    for (const s of stepEls) {
      const isDone = done.has(s.id);
      s.el.classList.toggle('is-done', isDone);
      s.el.classList.toggle('is-current', current?.id === s.id);
      setChildren(s.badge, isDone ? CHECK : String(s.i + 1));
    }
    voiceStep.classList.toggle('is-done', done.has('voice'));
    setChildren(voiceBadge, done.has('voice') ? CHECK : icons.mic(16, 1.8));
    handPick.sync(state.view.hand);
    holdPick.sync(state.view.palmHoldMs);
    micBtn.hidden = state.devices.mic === 'on' || state.devices.mic === 'unsupported';

    if (current) {
      setText(doTitle, current.doTitle);
      setText(doHint, typeof current.doHint === 'function' ? current.doHint(state) : current.doHint);
    } else {
      setText(doTitle, 'All three gestures work');
      setText(doHint, 'Try your voice next, or continue to your first session.');
    }
    let progress = 0;
    if (!current) progress = 1;
    else if (current.id === 'palm') progress = state.gesture.palm;
    else if (current.id === 'volume' && state.gesture.volume) progress = 0.5;
    ringArc.set(progress);
    setText(ringPct, `${Math.round(progress * 100)}%`);

    const allDone = STEPS.every((s) => done.has(s.id));
    next.className = allDone ? 'btn-primary btn-primary--md' : 'btn-outline btn-outline--md';
    setText(next, allDone ? 'Continue' : 'Skip tutorial');
  }

  render(store.getState());
  const off = store.subscribe((s) => `${s.devices.camera}|${s.devices.mic}|${s.status.hand}|${s.view.hand}|${s.view.palmHoldMs}|${s.gesture.palm}|${Boolean(s.gesture.volume)}`, () => render(store.getState()));
  return () => {
    off();
    offSignals();
    syncView(false);
  };
}

function svgRing() {
  const NS = 'http://www.w3.org/2000/svg';
  const C = 2 * Math.PI * 22;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '52');
  svg.setAttribute('height', '52');
  svg.setAttribute('viewBox', '0 0 52 52');
  svg.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS(NS, 'circle');
  const arc = document.createElementNS(NS, 'circle');
  for (const c of [track, arc]) {
    c.setAttribute('cx', '26');
    c.setAttribute('cy', '26');
    c.setAttribute('r', '22');
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke-width', '4');
  }
  track.setAttribute('stroke', 'var(--line)');
  arc.setAttribute('stroke', 'var(--sage)');
  arc.setAttribute('stroke-linecap', 'round');
  arc.setAttribute('stroke-dasharray', C.toFixed(1));
  arc.setAttribute('transform', 'rotate(-90 26 26)');
  svg.append(track, arc);
  return {
    svg,
    set(p) {
      arc.setAttribute('stroke-dashoffset', (C * (1 - Math.min(1, Math.max(0, p)))).toFixed(1));
    },
  };
}
