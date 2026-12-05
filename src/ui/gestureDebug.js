/**
 * Gesture debug panel: a small floating camera window inside the app that
 * shows what the recogniser sees, live, while you use the real screens.
 *
 * Developer tool, not part of the report's design: it is not in the menus.
 * Toggle with the ` (backquote) key, or open the app with ?debug in the URL.
 *
 * - camera with landmarks (green = used, amber = seen but rejected)
 * - hand size / position, which fingers are extended, open palm / fist
 * - palm hold %, volume phase and value, fps
 * - the last recognised gestures with times
 * Thresholds are in src/config.js; /debug.html can record fixtures.
 */
import { h, setText, setChildren } from './dom.js';
import { mountCameraView } from './cameraView.js';
import { config } from '../config.js';

const W = 240;
const H = 180;
const REFRESH_MS = 100;
const MAX_EVENTS = 5;

export function mountGestureDebug(root, { store, bus, gestures, devices, signals }) {
  const cam = h('div', { class: 'gdebug__cam', 'aria-hidden': 'true' });
  const camOff = h('div', { class: 'gdebug__off' });
  const camBtn = h('button', { type: 'button', class: 'gdebug__btn' }, 'Turn on camera');
  camBtn.addEventListener('click', () => bus.dispatch('toggleCamera', {}, { source: 'pointer' }));
  const close = h('button', { type: 'button', class: 'gdebug__close', 'aria-label': 'Close gesture debug (`)', title: 'Close (`)' }, '×');
  close.addEventListener('click', () => bus.dispatch('toggleGestureDebug', {}, { source: 'pointer' }));

  const lines = h('pre', { class: 'gdebug__lines' });
  const events = h('div', { class: 'gdebug__events' });
  const bar = h('div', { class: 'gdebug__bar' }, h('div', { class: 'gdebug__fill' }));

  const el = h('section', { class: 'gdebug', 'aria-label': 'Gesture debug', hidden: true },
    h('div', { class: 'gdebug__head' }, h('span', {}, 'Gesture debug'), close),
    h('div', { class: 'gdebug__view' }, cam, h('div', { class: 'gdebug__offwrap' }, camOff, camBtn)),
    bar,
    lines,
    events,
  );
  root.append(el);

  const recent = [];
  let heard = '';
  const offSignals = signals.on((e) => {
    if (e.type === 'heard') {
      heard = e.alternatives.slice(0, 3).map((a) => `“${a.trim()}”`).join('  |  ');
      return;
    }
    const label = {
      palm: 'OPEN PALM → pause/resume',
      swipe: `SWIPE ${e.direction ?? ''} → break/focus`,
      volumeStart: 'VOLUME started',
      volumeLocked: `VOLUME locked at ${e.value}% (${e.reason})`,
      phrase: `VOICE ${e.kind}: “${e.text}”`,
    }[e.type];
    if (!label) return;
    recent.unshift(`${new Date().toLocaleTimeString()}  ${label}`);
    recent.length = Math.min(recent.length, MAX_EVENTS);
    setChildren(events, recent.map((r, i) => h('div', { class: i === 0 ? 'is-new' : '' }, r)));
  });

  let removeView = null;
  let viewOn = false;
  let timer = null;
  let lastFrames = 0;
  let lastAt = performance.now();
  let fps = 0;

  function syncView(on) {
    if (on === viewOn) return;
    viewOn = on;
    if (on) {
      mountCameraView(cam, {
        width: W,
        height: H,
        getVideo: () => devices?.video,
        getFrame: () => gestures.lastHand,
        getRawFrame: () => gestures.lastRaw,
      }).then((remove) => {
        if (viewOn) removeView = remove;
        else remove();
      }).catch((err) => console.warn('[debug] camera view', err));
    } else {
      removeView?.();
      removeView = null;
    }
  }

  function refresh() {
    const s = store.getState();
    const camState = s.devices.camera;
    const on = camState === 'on';
    syncView(on);
    camOff.parentElement.hidden = on;
    setText(camOff, {
      starting: 'Starting camera and loading the hand model…',
      denied: 'Camera blocked: allow it in the address bar.',
      error: 'Camera did not start.',
      unsupported: 'No camera in this browser.',
    }[camState] ?? 'Camera off');
    camBtn.hidden = camState === 'starting' || camState === 'unsupported';

    const d = gestures.debug;
    const now = performance.now();
    if (now - lastAt >= 1000) {
      fps = Math.round(((d.frames - lastFrames) * 1000) / (now - lastAt));
      lastFrames = d.frames;
      lastAt = now;
    }
    bar.firstChild.style.width = `${Math.round((d.palm ?? 0) * 100)}%`;

    const yes = (b) => (b ? 'yes' : 'no ');
    const f = d.fingers;
    const v = d.volume ?? {};
    const out = [
      `camera ${camState}   fps ${on ? fps : '-'}   tracking ${s.view.hand}`,
      d.hand
        ? `hand ${d.rejected ? `REJECTED: ${d.rejected}` : 'used'}   ${d.side ?? '?'} hand   score ${d.score?.toFixed(2)}`
        : 'hand  none',
    ];
    if (d.hand) {
      out.push(
        `size ${d.size.toFixed(0)} px (min ${config.gestures.minHandSizePx})   wrist x ${d.wrist.x.toFixed(2)} y ${d.wrist.y.toFixed(2)}`,
        `extended  T ${f.thumb ? '●' : '○'}  I ${f.index ? '●' : '○'}  M ${f.middle ? '●' : '○'}  R ${f.ring ? '●' : '○'}  P ${f.pinky ? '●' : '○'}`,
        `open palm ${yes(d.open)}   fist ${yes(d.fist)}   side zone ${yes(d.wrist.x < config.gestures.wristVolume.sideZone || d.wrist.x > 1 - config.gestures.wristVolume.sideZone)}`,
      );
    }
    out.push(
      `palm hold ${Math.round((d.palm ?? 0) * 100)}%${d.volumeBusy ? '  (paused: volume gesture)' : ''}`,
      `mic ${s.devices.mic}${heard ? `   heard ${heard}` : ''}`,
      `swipe  sideways ${(d.swipe?.dxH ?? 0).toFixed(1)} h (need ${config.gestures.swipe.minDistanceH})   up/down ${(d.swipe?.dyH ?? 0).toFixed(1)} h (max ${config.gestures.swipe.maxDyH})`,
      `volume ${v.phase ?? 'idle'}${v.value != null ? ` → ${v.value}%` : ''}${v.riseCm != null ? `  rise ${v.riseCm.toFixed(1)} cm` : ''}`,
    );
    setText(lines, out.join('\n'));
  }

  function render(open) {
    el.hidden = !open;
    if (open) {
      refresh();
      timer ??= setInterval(refresh, REFRESH_MS);
    } else {
      clearInterval(timer);
      timer = null;
      syncView(false);
    }
  }

  render(store.getState().ui.debug);
  const off = store.subscribe((s) => s.ui.debug, render);
  return () => {
    off();
    offSignals();
    clearInterval(timer);
    syncView(false);
    el.remove();
  };
}
