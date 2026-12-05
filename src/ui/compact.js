/**
 * Compact mode (report 4.14, fig 4.13, F7-Compact.html).
 *
 * While the user works in slides, a document or an IDE, FlowStateMK shrinks
 * to a card: mini ring, time, sprint, 52 px Pause, Hand / Mic / sound
 * status, and a short confirmation under it when a thought is parked.
 *
 * Where the Document Picture-in-Picture API exists, the card lives in an
 * always-on-top PiP window, so it floats over other apps. That window is
 * visible while the main tab may be hidden, so the hand-detection loop and
 * the clock are driven from its animation frames (a hidden tab gets none).
 * Elsewhere the card falls back to an in-window layout, snapped to the
 * top-right corner (a corner target by Fitts' law).
 *
 * Switching away (report Table 4: "C, View › Compact mode, or switching
 * window"): a page may only open a PiP window after a click or key press,
 * except through Chrome's automatic picture-in-picture, which calls the
 * Media Session "enterpictureinpicture" handler when the user switches to
 * another tab while the page is using the camera or microphone (or playing
 * media). We register that handler while a session runs. Where the browser
 * doesn't offer it, nothing happens and C still works.
 */
import { h, setText, setChildren } from './dom.js';
import { icons } from './icons.js';
import { remaining } from '../core/timer.js';
import { formatClock, ringFraction, activeSoundId, SOUNDS } from '../core/display.js';
import { attachKeyboard } from '../input/keyboard.js';

// Chrome's PiP frame takes ~100 px of the requested height for its own bar,
// so ask for more and then fit the window to the card (see fitPip).
const PIP_SIZE = { width: 340, height: 280 };
const PARKED_ROOM = 52; // space under the card for "Parked · …"
const PARKED_MS = 4000;
const R = 28;
const C = 2 * Math.PI * R;

export function createCompactMode({ store, bus, doc, scheduler, clock }) {
  const win = doc.defaultView;
  let pip = null; // PiP window, when used
  let card = null; // mounted card (cleanup fn)
  let pipLoop = null;

  const supported = () => Boolean(win.documentPictureInPicture?.requestWindow);

  function setCompact(on, where = null) {
    store.setState((s) => ({ view: { ...s.view, compact: on, compactWhere: where } }));
  }

  /** Called from the C key / menu click (a user gesture, needed for PiP). */
  function toggle() {
    if (store.getState().view.compact) close();
    else open();
  }

  function open() {
    if (supported()) {
      win.documentPictureInPicture
        .requestWindow(PIP_SIZE)
        .then((w) => mountInPip(w))
        .catch(() => mountInWindow()); // refused or failed: fall back
    } else {
      mountInWindow();
    }
  }

  function mountInPip(w) {
    pip = w;
    copyStyles(doc, w.document);
    w.document.documentElement.dataset.screen = 'compact';
    w.document.body.className = 'pip-body';
    const host = w.document.createElement('div');
    w.document.body.append(host);
    card = mountCompactCard(host, { store, bus, inPip: true, themeRoot: w.document.documentElement });
    fitPip(w, host);
    const offKeys = attachKeyboard(w, bus, store);
    scheduler?.setWindow(w);

    // The clock and detection follow this window's frames while it is open.
    let last = 0;
    const loop = (t) => {
      if (!pip) return;
      if (t - last > 250) {
        last = t;
        clock?.tick?.();
      }
      pipLoop = w.requestAnimationFrame(loop);
    };
    pipLoop = w.requestAnimationFrame(loop);

    w.addEventListener('pagehide', () => {
      offKeys();
      cleanup();
      setCompact(false);
    }, { once: true });
    setCompact(true, 'pip');
  }

  function mountInWindow() {
    const host = doc.getElementById('compact-root') ?? doc.body.appendChild(Object.assign(doc.createElement('div'), { id: 'compact-root' }));
    card = mountCompactCard(host, { store, bus, inPip: false });
    setCompact(true, 'window');
  }

  function cleanup() {
    card?.();
    card = null;
    if (pip) {
      pip.cancelAnimationFrame?.(pipLoop);
      scheduler?.setWindow(null);
    }
    pip = null;
  }

  function close() {
    const w = pip;
    cleanup();
    w?.close();
    setCompact(false);
  }

  // Automatic compact mode when the user switches tab (see the header comment).
  const session = win.navigator?.mediaSession;
  let autoOn = false;
  function setAutoHandler(on) {
    if (!session?.setActionHandler || !supported() || on === autoOn) return;
    try {
      session.setActionHandler('enterpictureinpicture', on ? autoOpen : null);
      autoOn = on;
    } catch {
      // This browser doesn't know the action: compact mode stays manual.
    }
  }
  function autoOpen() {
    const s = store.getState();
    if (s.view.compact || !s.session || s.screen !== 'focus') return;
    win.documentPictureInPicture
      .requestWindow(PIP_SIZE)
      .then((w) => mountInPip(w))
      .catch(() => {}); // refused: the tab is hidden, so an in-window card would help nobody
  }
  const offAuto = store.subscribe((s) => Boolean(s.session) && s.screen === 'focus', setAutoHandler);
  setAutoHandler(Boolean(store.getState().session) && store.getState().screen === 'focus');

  // Leaving the session (end, summary) closes compact mode.
  const off = store.subscribe((s) => Boolean(s.session), (has) => {
    if (!has && store.getState().view.compact) close();
  });

  return {
    toggle,
    close,
    destroy() {
      off();
      offAuto();
      setAutoHandler(false);
      close();
    },
    get supported() {
      return supported();
    },
  };
}

/** The card itself; works in the PiP document or the main one. Returns cleanup. */
export function mountCompactCard(host, { store, bus, inPip, themeRoot }) {
  const send = (name) => () => bus.dispatch(name, {}, { source: 'pointer' });
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '64');
  svg.setAttribute('height', '64');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS(NS, 'circle');
  const arc = document.createElementNS(NS, 'circle');
  for (const c of [track, arc]) {
    c.setAttribute('cx', '32');
    c.setAttribute('cy', '32');
    c.setAttribute('r', String(R));
  }
  track.setAttribute('class', 'mini__track');
  arc.setAttribute('class', 'mini__arc');
  arc.setAttribute('stroke-dasharray', C.toFixed(1));
  arc.setAttribute('transform', 'rotate(-90 32 32)');
  svg.append(track, arc);

  const time = h('div', { class: 'compact__time' });
  const label = h('div', { class: 'compact__label' });
  const pause = h('button', { type: 'button', class: 'compact__pause' });
  pause.addEventListener('click', send('togglePause'));
  const expand = h('button', { type: 'button', class: 'compact__expand', 'aria-label': 'Expand to full view', title: 'Expand to full view (C)' },
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>');
  expand.addEventListener('click', send('toggleCompact'));
  const hand = statusPill('Hand');
  const mic = statusPill('Mic');
  const sound = h('span', { class: 'compact__pill' });
  const parked = h('div', { class: 'compact__parked', role: 'status', 'aria-live': 'polite', hidden: true });

  const el = h('div', { class: `compact${inPip ? ' compact--pip' : ''}`, role: 'region', 'aria-label': 'Focus timer, compact' },
    h('div', { class: 'compact__card' },
      h('div', { class: 'compact__row' },
        h('div', { class: 'compact__ring' }, svg),
        h('div', { class: 'compact__text' }, time, label),
        pause,
        expand,
      ),
      h('div', { class: 'compact__pills' }, hand.el, mic.el, sound),
    ),
    parked,
  );
  host.replaceChildren(el);

  let lastThought = store.getState().thoughts[0]?.id ?? null;
  let parkedTimer = null;
  let lastPaused = null;

  function render(s) {
    if (themeRoot) {
      themeRoot.dataset.phase = s.timer.phase === 'break' ? 'break' : 'focus';
    }
    const t = s.now ?? Date.now();
    setText(time, formatClock(remaining(s.timer, t)));
    const of = `${s.timer.sprintIndex} of ${s.session?.sprints ?? '?'}`;
    setText(label, s.timer.paused ? `Paused · sprint ${of}` : s.timer.phase === 'break' ? `Break · after sprint ${of}` : `Focus · sprint ${of}`);
    arc.setAttribute('stroke-dashoffset', (C * (1 - ringFraction(s.timer, t))).toFixed(1));
    if (lastPaused !== s.timer.paused) {
      lastPaused = s.timer.paused;
      setChildren(pause, s.timer.paused ? icons.play(18) : icons.pause(18));
      pause.setAttribute('aria-label', s.timer.paused ? 'Resume (Space)' : 'Pause (Space)');
    }
    hand.set(s.devices.camera === 'on');
    mic.set(s.devices.mic === 'on');
    const id = activeSoundId(s);
    setText(sound, id === 'none' ? 'No sound' : `${SOUNDS[id]} ${s.sound.muted ? 'muted' : `${s.sound.volume}%`}`);

    // "Parked · …" under the card when a thought arrives (by voice or T).
    const newest = s.thoughts[0];
    if (newest && newest.id !== lastThought && newest.sessionId === s.session?.id) {
      setText(parked, `Parked · ${newest.text}`);
      parked.hidden = false;
      clearTimeout(parkedTimer);
      parkedTimer = setTimeout(() => {
        parked.hidden = true;
      }, PARKED_MS);
    }
    lastThought = newest?.id ?? null;
  }

  render(store.getState());
  const off = store.subscribe(render);
  return () => {
    off();
    clearTimeout(parkedTimer);
    el.remove();
  };
}

function statusPill(name) {
  const dot = h('span', { class: 'compact__dot' });
  const text = h('span');
  const el = h('span', { class: 'compact__pill' }, dot, text);
  return {
    el,
    set(on) {
      dot.classList.toggle('is-on', on);
      setText(text, on ? name : `${name} off`);
    },
  };
}

/** Resize the PiP window so the card and the "Parked" note fit exactly. */
function fitPip(w, host) {
  try {
    const card = host.querySelector('.compact__card');
    const need = Math.ceil(card.getBoundingClientRect().height + PARKED_ROOM);
    const dy = need - w.innerHeight;
    if (Math.abs(dy) > 4) w.resizeBy(0, dy);
  } catch {
    /* resizing needs a user gesture; the window is still usable */
  }
}

/** Copy the app's styles into the PiP document (same-origin sheets inline, others linked). */
function copyStyles(from, to) {
  for (const sheet of from.styleSheets) {
    try {
      const css = [...sheet.cssRules].map((r) => r.cssText).join('\n');
      const style = to.createElement('style');
      style.textContent = css;
      to.head.append(style);
    } catch {
      if (sheet.href) {
        const link = to.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        to.head.append(link);
      }
    }
  }
}
