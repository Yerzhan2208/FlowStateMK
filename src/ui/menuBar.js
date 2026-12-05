/**
 * Menu bar (report 4.3 / 4.9, fig 4.2 / 4.8 / F3b-Menu.html).
 *
 * Five titles flush with the top edge; each opens a menu over the screen
 * while the timer keeps running. Shortcuts shown on the right, separators,
 * greyed-out (not removed) disabled items, two submenus that open to the
 * right with radio items.
 *
 * Keyboard: Alt opens (keyboard.js), ← → switch menus or open/close a
 * submenu, ↑ ↓ move, Enter/Space activate, Esc closes (a submenu first),
 * Tab closes. Pointer: click a title, hover to switch, click outside closes.
 *
 * Which menu is open lives in the store (ui.menu) so the rest of the app
 * knows; the highlighted item is local to this module.
 */
import { h, setText, setChildren } from './dom.js';
import { icons } from './icons.js';
import { MENUS, resolveMenu } from '../core/menuModel.js';

const CHIP_TEXT = {
  hand: { off: 'Hand off', idle: 'Hand', found: 'Hand', tracking: 'Tracking wrist' },
  mic: { off: 'Mic off', listening: 'Mic' },
  face: { off: 'Present off', present: 'Present', absent: 'No face' },
};

const CHEVRON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

export function mountMenuBar(root, { store, bus }) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;

  // ---------- static structure ----------
  // Hand and Mic chips are buttons: a click turns the camera / microphone on or off.
  const chips = {
    hand: chip(icons.hand(), () => bus.dispatch('toggleCamera', {}, { source: 'pointer' }), 'camera'),
    mic: chip(icons.mic(), () => bus.dispatch('toggleMic', {}, { source: 'pointer' }), 'microphone'),
    face: chip(icons.person()),
  };
  const titles = MENUS.map((menu, index) => {
    const btn = h('button', {
      class: 'menubar__title',
      type: 'button',
      role: 'menuitem',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      id: `menu-title-${index}`,
    }, menu.title);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); // keep focus where it is; the menu manages its own
      openedByPointer = true;
      bus.dispatch('openMenu', { index }, { source: 'pointer' });
    });
    btn.addEventListener('click', (e) => {
      // keyboard activation of a focused title (Enter/Space) arrives as a click without pointerdown
      if (e.detail === 0) bus.dispatch('openMenu', { index }, { source: 'key' });
    });
    btn.addEventListener('pointerenter', () => {
      const open = store.getState().ui.menu;
      if (open != null && open !== index) {
        openedByPointer = true;
        bus.dispatch('openMenu', { index, force: true }, { source: 'pointer' });
      }
    });
    return btn;
  });

  const chipRow = h('div', { class: 'menubar__chips', role: 'status', 'aria-label': 'Input status' },
    chips.hand.el, chips.mic.el, chips.face.el);
  const titleRow = h('div', { class: 'menubar__titles', role: 'menubar', 'aria-label': 'Main menu' }, titles);
  const dropdown = h('div', { class: 'menu', role: 'menu', hidden: true });
  const submenu = h('div', { class: 'menu menu--sub', role: 'menu', hidden: true });

  const nav = h('nav', { class: 'menubar', 'aria-label': 'Menu bar' },
    h('div', { class: 'menubar__brand' }, h('span', { class: 'menubar__dot', 'aria-hidden': 'true' }), 'FlowStateMK'),
    titleRow,
    h('div', { class: 'menubar__spacer' }),
    chipRow,
    dropdown,
    submenu,
  );
  root.replaceChildren(nav);

  // ---------- local menu state ----------
  let openIndex = null;
  let resolved = null; // resolved items of the open menu
  let active = -1; // highlighted item in the open menu
  let subOpen = false;
  let subActive = -1;
  let openedByPointer = false;
  let returnFocus = null;
  let signature = '';

  const selectable = (items) => items.map((it, i) => (!it.sep && it.enabled ? i : -1)).filter((i) => i >= 0);
  const step = (items, from, dir) => {
    const idx = selectable(items);
    if (!idx.length) return -1;
    const pos = idx.indexOf(from);
    if (pos === -1) return dir > 0 ? idx[0] : idx[idx.length - 1];
    return idx[(pos + dir + idx.length) % idx.length];
  };

  function activate(item) {
    if (!item || item.sep || !item.enabled) return;
    if (item.kind === 'submenu') {
      openSub(true);
      return;
    }
    bus.dispatch('closeMenu', {}, { source: 'menu' });
    bus.dispatch(item.command, item.args, { source: 'menu' });
  }

  function openSub(focusFirst) {
    const item = resolved?.items[active];
    if (!item || item.kind !== 'submenu') return;
    subOpen = true;
    subActive = focusFirst ? step(item.submenu, -1, 1) : -1;
    draw();
  }

  function closeSub() {
    subOpen = false;
    subActive = -1;
    draw();
  }

  // ---------- drawing ----------
  function itemEl(item, i, isSub, marks) {
    if (item.sep) return h('div', { class: 'menu__sep', role: 'separator' });
    const isActive = isSub ? i === subActive : i === active;
    const role = item.kind === 'radio' ? 'menuitemradio' : item.kind === 'check' ? 'menuitemcheckbox' : 'menuitem';
    const lead = marks
      ? h('span', { class: `menu__mark menu__mark--${item.kind}${item.checked ? ' is-on' : ''}`, 'aria-hidden': 'true' })
      : null;
    const trail = item.kind === 'submenu' ? CHEVRON : item.key ? h('span', { class: 'menu__key' }, item.key) : null;
    const el = h('div', {
      class: `menu__item${isActive ? ' is-active' : ''}${item.kind === 'submenu' && subOpen && !isSub ? ' is-open' : ''}`,
      role,
      tabindex: '-1',
      'aria-disabled': item.enabled ? null : 'true',
      'aria-checked': item.checked == null ? null : String(item.checked),
      'aria-haspopup': item.kind === 'submenu' ? 'menu' : null,
      'aria-expanded': item.kind === 'submenu' ? String(subOpen) : null,
    }, lead, h('span', { class: 'menu__label' }, item.label), trail);

    el.addEventListener('pointerenter', () => {
      if (!item.enabled) return;
      if (isSub) {
        subActive = i;
      } else {
        active = i;
        if (item.kind === 'submenu') {
          subOpen = true;
          subActive = -1;
        } else {
          subOpen = false;
        }
      }
      draw();
    });
    el.addEventListener('click', () => {
      if (isSub) subActive = i;
      else active = i;
      activate(item);
    });
    return el;
  }

  // Items are rebuilt only when what they show changes. Rebuilding on every
  // state change (the clock ticks 4x a second) or on hover replaced the
  // element under the pointer between mouse down and up, so the browser
  // never fired the click.
  let dropKey = null;
  let subKey = null;
  const itemsKey = (items, marks) =>
    JSON.stringify([marks, items.map((it) => (it.sep ? 0 : [it.label, it.enabled, it.checked, it.kind, it.key ?? null]))]);

  function paint(container, items, isSub, marks, key, prevKey) {
    if (key !== prevKey) {
      setChildren(container, items.map((it, i) => itemEl(it, i, isSub, marks)));
      return key;
    }
    [...container.children].forEach((el, i) => {
      const item = items[i];
      if (!item || item.sep) return;
      el.classList.toggle('is-active', isSub ? i === subActive : i === active);
      if (!isSub && item.kind === 'submenu') {
        el.classList.toggle('is-open', subOpen);
        el.setAttribute('aria-expanded', String(subOpen));
      }
    });
    return key;
  }

  function draw() {
    if (openIndex == null || !resolved) {
      dropdown.hidden = true;
      submenu.hidden = true;
      dropKey = null;
      subKey = null;
      return;
    }
    dropKey = paint(dropdown, resolved.items, false, resolved.marks, `${openIndex}|${itemsKey(resolved.items, resolved.marks)}`, dropKey);
    dropdown.setAttribute('aria-labelledby', `menu-title-${openIndex}`);
    dropdown.style.left = `${titles[openIndex].offsetLeft}px`;
    dropdown.hidden = false;

    const parent = resolved.items[active];
    if (subOpen && parent?.kind === 'submenu') {
      const marks = parent.submenu.some((s) => s.kind === 'radio' || s.kind === 'check');
      subKey = paint(submenu, parent.submenu, true, marks, `${openIndex}|${active}|${itemsKey(parent.submenu, marks)}`, subKey);
      submenu.setAttribute('aria-label', parent.label);
      const rowEl = dropdown.children[active];
      submenu.style.left = `${dropdown.offsetLeft + dropdown.offsetWidth + 4}px`;
      submenu.style.top = `${dropdown.offsetTop + (rowEl ? rowEl.offsetTop : 0) - 6}px`;
      submenu.hidden = false;
    } else {
      subOpen = false;
      submenu.hidden = true;
      subKey = null;
    }

    // Move DOM focus to the highlighted item so screen readers follow.
    const target = subOpen && subActive >= 0 ? submenu.children[subActive] : active >= 0 ? dropdown.children[active] : dropdown;
    if (target && doc.activeElement !== target) {
      if (target === dropdown) dropdown.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  }

  function sync(state) {
    const visible = state.screen === 'start' || state.screen === 'focus';
    nav.hidden = !visible;
    chipRow.hidden = state.screen !== 'focus';
    const device = { hand: state.devices?.camera, mic: state.devices?.mic, face: state.devices?.camera };
    for (const key of Object.keys(chips)) {
      const value = state.status[key] ?? 'off';
      const d = device[key];
      let text = CHIP_TEXT[key][value] ?? value;
      if (value === 'off' && d === 'starting') text = `${CHIP_TEXT[key].idle ?? CHIP_TEXT[key].present ?? CHIP_TEXT[key].listening}…`;
      if (value === 'off' && d === 'denied') text = `${text.replace(' off', '')} blocked`;
      chips[key].set(text, value);
    }

    const index = state.ui.menu;
    if (index !== openIndex) {
      const wasClosed = openIndex == null;
      if (wasClosed && index != null) returnFocus = doc.activeElement;
      openIndex = index;
      subOpen = false;
      subActive = -1;
      titles.forEach((t, i) => {
        t.classList.toggle('is-open', i === index);
        t.setAttribute('aria-expanded', String(i === index));
      });
      if (index == null) {
        resolved = null;
        signature = '';
        draw();
        if (returnFocus && nav.contains(doc.activeElement)) returnFocus.focus?.({ preventScroll: true });
        else if (nav.contains(doc.activeElement)) doc.activeElement.blur();
        returnFocus = null;
        openedByPointer = false;
        return;
      }
      resolved = resolveMenu(index, state, bus);
      signature = JSON.stringify(resolved);
      active = openedByPointer ? -1 : step(resolved.items, -1, 1);
      openedByPointer = false;
      draw();
      return;
    }

    // Same menu still open: redraw only if labels / enabled / checks changed.
    if (openIndex != null) {
      const next = resolveMenu(openIndex, state, bus);
      const sig = JSON.stringify(next);
      if (sig !== signature) {
        resolved = next;
        signature = sig;
        draw();
      }
    }
  }

  // ---------- keyboard while open ----------
  function onKeyDown(e) {
    if (openIndex == null || !resolved) return;
    const items = resolved.items;
    const sub = subOpen ? items[active]?.submenu : null;
    let handled = true;

    switch (e.key) {
      case 'Escape':
        if (subOpen) closeSub();
        else bus.dispatch('closeMenu', {}, { source: 'key' });
        break;
      case 'ArrowDown':
      case 'ArrowUp': {
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        if (sub) subActive = step(sub, subActive, dir);
        else active = step(items, active, dir);
        draw();
        break;
      }
      case 'ArrowRight':
        if (!subOpen && items[active]?.kind === 'submenu') openSub(true);
        else bus.dispatch('openMenu', { index: (openIndex + 1) % MENUS.length, force: true }, { source: 'key' });
        break;
      case 'ArrowLeft':
        if (subOpen) closeSub();
        else bus.dispatch('openMenu', { index: (openIndex - 1 + MENUS.length) % MENUS.length, force: true }, { source: 'key' });
        break;
      case 'Home':
      case 'End': {
        const dir = e.key === 'Home' ? 1 : -1;
        if (sub) subActive = step(sub, -1, dir);
        else active = step(items, -1, dir);
        draw();
        break;
      }
      case 'Enter':
      case ' ':
        if (sub) activate(sub[subActive]);
        else activate(items[active]);
        break;
      case 'Tab':
        bus.dispatch('closeMenu', {}, { source: 'key' });
        handled = false;
        break;
      default:
        handled = e.key !== 'Alt'; // swallow other keys so shortcuts don't fire under an open menu
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onPointerDown(e) {
    if (openIndex == null) return;
    if (!nav.contains(e.target)) bus.dispatch('closeMenu', {}, { source: 'pointer' });
  }

  win.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('pointerdown', onPointerDown, true);

  sync(store.getState());
  const unsubscribe = store.subscribe(sync);
  return () => {
    unsubscribe();
    win.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('pointerdown', onPointerDown, true);
  };
}

function chip(icon, onClick, device) {
  const label = h('span');
  const el = onClick
    ? h('button', { class: 'chip chip--button', type: 'button' }, icon, label)
    : h('span', { class: 'chip' }, icon, label);
  if (onClick) el.addEventListener('click', onClick);
  return {
    el,
    set(text, value) {
      setText(label, text);
      el.dataset.state = value;
      if (device) {
        el.setAttribute('aria-label', value === 'off' ? `${text}. Turn on the ${device}` : `${text}. Turn off the ${device}`);
        el.title = value === 'off' ? `Turn on the ${device}` : `Turn off the ${device}`;
      }
    },
  };
}
