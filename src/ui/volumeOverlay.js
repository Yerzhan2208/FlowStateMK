/**
 * Volume overlay (report 4.10, fig 4.9, F4-Volume.html). Opens while the
 * wrist-height gesture is active: the screen dims, a tall bar shows the
 * level, plus a small camera view with the up/down axis. Closing the hand
 * locks the level; the overlay then fades.
 */
import { h, setText, setChildren } from './dom.js';
import { icons } from './icons.js';
import { SOUNDS, activeSoundId } from '../core/display.js';
import { mountCameraView } from './cameraView.js';

const FADE_MS = 600;

export function mountVolumeOverlay(root, { store, devices, gestures }) {
  const fill = h('div', { class: 'vbar__fill' });
  const knob = h('div', { class: 'vbar__knob' });
  const pct = h('div', { class: 'vol__pct' });
  const soundIcon = h('span', { class: 'vol__icon' });
  const soundName = h('span');
  const eyebrow = h('div', { class: 'vol__eyebrow' });
  const cam = h('div', { class: 'vol__camera', 'aria-hidden': 'true' });

  const el = h('div', { class: 'vol-overlay', hidden: true },
    h('div', { class: 'backdrop' }),
    h('div', { class: 'vol', role: 'dialog', 'aria-label': 'Adjusting volume', 'aria-live': 'polite' },
      h('div', { class: 'vbar' },
        h('div', { class: 'vbar__track' }, fill),
        knob,
        h('div', { class: 'vbar__tick', style: 'top: 0' }, '100'),
        h('div', { class: 'vbar__tick', style: 'top: 166px' }, '50'),
        h('div', { class: 'vbar__tick', style: 'bottom: 0' }, '0'),
      ),
      h('div', { class: 'vol__body' },
        eyebrow,
        pct,
        h('div', { class: 'vol__sound' }, soundIcon, soundName),
        h('div', { class: 'vol__steps' },
          step('1', 'Move your wrist up or down'),
          step('2', 'Small moves change it slowly; big moves change it fast'),
          step('3', 'Close your hand to lock the level'),
        ),
      ),
    ),
    cam,
  );
  root.append(el);

  let visible = false;
  let hideTimer = null;
  let removeCam = null;

  function show() {
    clearTimeout(hideTimer);
    el.hidden = false;
    el.classList.remove('is-fading');
    if (!visible) {
      visible = true;
      mountCameraView(cam, {
        width: 200,
        height: 130,
        getVideo: () => devices?.video,
        getFrame: () => gestures?.lastHand,
        axis: true,
      }).then((remove) => {
        if (visible) removeCam = remove;
        else remove();
      }).catch(() => {});
    }
  }

  function hide() {
    if (!visible) return;
    visible = false;
    setText(eyebrow, 'Volume locked');
    el.classList.add('is-fading');
    hideTimer = setTimeout(() => {
      el.hidden = true;
      removeCam?.();
      removeCam = null;
    }, FADE_MS);
  }

  function render(state) {
    const vol = state.gesture.volume;
    const value = vol ? vol.value : state.sound.volume;
    setText(pct, `${value}%`);
    fill.style.height = `${value}%`;
    knob.style.bottom = `calc(${value}% - 6px)`;
    const id = activeSoundId(state);
    setChildren(soundIcon, id === 'rain' ? icons.rain() : icons.waves());
    setText(soundName, SOUNDS[id]);
    if (vol) {
      setText(eyebrow, 'Adjusting volume');
      show();
    } else hide();
  }

  render(store.getState());
  const off = store.subscribe((s) => s.gesture.volume ?? s.sound, () => render(store.getState()));
  return () => {
    off();
    clearTimeout(hideTimer);
    removeCam?.();
  };
}

function step(n, text) {
  return h('div', { class: 'vol__step' }, h('span', { class: 'vol__n' }, n), h('span', {}, text));
}
