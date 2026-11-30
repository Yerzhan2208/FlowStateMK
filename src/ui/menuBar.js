/**
 * Menu bar shell: brand, five titles, three status chips.
 * The dropdown menus are Phase 2; the titles are plain buttons for now.
 */
import { h, setText } from './dom.js';
import { icons } from './icons.js';

export const MENU_TITLES = ['Session', 'Sound', 'Thoughts', 'View', 'Help'];

const CHIP_TEXT = {
  hand: { off: 'Hand off', idle: 'Hand', found: 'Hand', tracking: 'Tracking wrist' },
  mic: { off: 'Mic off', listening: 'Mic' },
  face: { off: 'Present off', present: 'Present', absent: 'No face' },
};

export function mountMenuBar(root, store) {
  const chips = {
    hand: chip(icons.hand()),
    mic: chip(icons.mic()),
    face: chip(icons.person()),
  };

  const nav = h(
    'nav',
    { class: 'menubar', 'aria-label': 'Menu bar' },
    h('div', { class: 'menubar__brand' }, h('span', { class: 'menubar__dot', 'aria-hidden': 'true' }), 'FlowStateMK'),
    MENU_TITLES.map((title) => h('button', { class: 'menubar__title', type: 'button' }, title)),
    h('div', { class: 'menubar__spacer' }),
    h('div', { class: 'menubar__chips', role: 'status', 'aria-label': 'Input status' }, chips.hand.el, chips.mic.el, chips.face.el),
  );
  root.replaceChildren(nav);

  function render(status) {
    for (const key of Object.keys(chips)) {
      const value = status[key] ?? 'off';
      chips[key].set(CHIP_TEXT[key][value] ?? value, value);
    }
  }
  render(store.getState().status);
  return store.subscribe((s) => s.status, render);
}

function chip(icon) {
  const label = h('span');
  const el = h('span', { class: 'chip' }, icon, label);
  return {
    el,
    set(text, value) {
      setText(label, text);
      el.dataset.state = value;
    },
  };
}
