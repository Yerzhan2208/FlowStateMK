/**
 * Overlays driven by state.ui.overlay:
 *   confirm (endSession | newSession), customLength, thoughtField,
 *   thoughtsList, help (gestures | voice | camera)
 * plus the toast in state.ui.toast.
 *
 * Dialog buttons dispatch the same commands as the menu and keys, with
 * { confirmed: true } or the collected value. Esc closes (keyboard.js),
 * as does a click on the backdrop. Focus moves into the dialog and back
 * to where it was when it closes.
 */
import { h, setChildren, setText } from './dom.js';
import { icons } from './icons.js';
import { MENUS, resolveMenu } from '../core/menuModel.js';
import { sessionThoughts } from '../core/session.js';
import { thoughtMeta, formatHold } from '../core/display.js';
import { SPRINT_LIMITS } from '../core/appCommands.js';
import { awayMessage } from '../input/presence/presence.js';

const TOAST_MS = 2500;

export function mountOverlays(root, { store, bus, now }) {
  const doc = root.ownerDocument;
  const send = (name, args = {}) => bus.dispatch(name, args, { source: 'pointer' });
  const close = () => send('closeOverlay');

  const layer = h('div', { class: 'overlay-layer' });
  const toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

  // Voice transcript capsule (fig 4.10): live while speaking, then Undo / Edit for 4 s.
  const capEyebrow = h('div', { class: 'capsule__eyebrow' });
  const capText = h('div', { class: 'capsule__text' });
  const capUndo = h('button', { type: 'button', class: 'capsule__btn' }, 'Undo');
  const capEdit = h('button', { type: 'button', class: 'capsule__btn' }, 'Edit');
  const capsuleEl = h('div', { class: 'overlay overlay--capsule', hidden: true },
    h('div', { class: 'capsule', role: 'status', 'aria-live': 'polite' },
      h('div', { class: 'capsule__badge' }, icons.mic(20, 1.8)),
      h('div', { class: 'capsule__body' }, capEyebrow, capText),
      capUndo,
      capEdit,
    ),
  );
  capUndo.addEventListener('click', () => {
    const id = store.getState().ui.capsule?.thoughtId;
    if (id) send('undoThought', { id });
  });
  capEdit.addEventListener('click', () => {
    const id = store.getState().ui.capsule?.thoughtId;
    if (id) send('editThought', { id });
  });
  root.replaceChildren(layer, capsuleEl, toastEl);
  let capsuleTimer = null;
  let shownCapsule = null;
  function renderCapsule(cap) {
    if (cap === shownCapsule) return;
    shownCapsule = cap;
    clearTimeout(capsuleTimer);
    if (!cap) {
      capsuleEl.hidden = true;
      return;
    }
    capsuleEl.hidden = false;
    const live = Boolean(cap.live);
    setText(capEyebrow, live ? 'Listening · timer still running' : 'Saved to thoughts · timer still running');
    setChildren(capText, '“Sudden thought: ', h('strong', {}, cap.text || '…'), '”');
    capUndo.hidden = live;
    capEdit.hidden = live;
    if (!live) {
      const wait = Math.max(0, (cap.until ?? 0) - Date.now());
      capsuleTimer = setTimeout(() => send('dismissCapsule'), wait || 4000);
    }
  }

  let current = null; // key of the overlay on screen
  let returnFocus = null;
  let toastTimer = null;

  function render(state) {
    const ov = state.ui.overlay;
    const key = ov ? JSON.stringify(ov) : null;

    if (key !== current) {
      if (!current && key) returnFocus = doc.activeElement;
      current = key;
      if (!ov) {
        layer.replaceChildren();
        if (returnFocus && doc.contains(returnFocus)) returnFocus.focus?.({ preventScroll: true });
        returnFocus = null;
      } else {
        const view = build(ov, state);
        layer.replaceChildren(view.el);
        (view.focus ?? view.el.querySelector('button, input'))?.focus({ preventScroll: true });
      }
    } else if (ov?.type === 'thoughtsList') {
      refreshThoughtsList(state);
    }

    renderToast(state.ui.toast);
    renderCapsule(state.ui.overlay ? null : state.ui.capsule ?? null);
  }

  // ---------- builders ----------
  function build(ov, state) {
    switch (ov.type) {
      case 'confirm':
        return ov.kind === 'endSession' ? confirmEnd(state) : confirmNew(state);
      case 'customLength':
        return customLength(state);
      case 'thoughtField':
        return thoughtField(ov);
      case 'thoughtsList':
        return thoughtsList(state);
      case 'help':
        return help(ov.section, state);
      case 'away':
        return awayBox(ov);
      default:
        return { el: h('div') };
    }
  }

  function dialog({ title, subtitle, icon, body, actions, label, wide }) {
    const card = h('div', {
      class: `dialog${wide ? ' dialog--wide' : ''}`,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': label ?? title,
    },
      h('div', { class: 'dialog__head' },
        icon ? h('div', { class: 'dialog__icon' }, icon) : null,
        h('div', {},
          h('div', { class: 'dialog__title' }, title),
          subtitle ? h('div', { class: 'dialog__subtitle' }, subtitle) : null,
        ),
      ),
      body,
      actions ? h('div', { class: 'dialog__actions' }, actions) : null,
    );
    const backdrop = h('div', { class: 'backdrop' });
    backdrop.addEventListener('pointerdown', close);
    trapFocus(card);
    return h('div', { class: 'overlay' }, backdrop, card);
  }

  /** Welcome back (fig 4.12): what happened, why, and the two choices. */
  function awayBox(away) {
    const resume = h('button', { type: 'button', class: 'btn-primary btn-primary--block' }, 'Resume · Space');
    resume.addEventListener('click', () => {
      send('closeOverlay');
      if (bus.isEnabled('togglePause') && store.getState().timer.paused) send('togglePause');
    });
    const keep = h('button', { type: 'button', class: 'btn-outline btn-outline--block' }, 'Keep paused');
    keep.addEventListener('click', close);
    const card = dialog({
      title: 'Welcome back',
      subtitle: 'Your timer paused itself while you were away',
      icon: icons.person(24),
      label: 'You stepped away',
      body: h('div', { class: 'dialog__text' }, ...awayParts(away)),
      actions: [resume, keep],
    });
    card.querySelector('.dialog').setAttribute('role', 'alertdialog');
    card.querySelector('.dialog').append(
      h('div', { class: 'dialog__foot' }, 'Change the wait time or turn this off in View › Presence'));
    return { el: card, focus: resume };
  }

  function confirmEnd(state) {
    const sprint = state.timer.sprintIndex;
    const ok = h('button', { type: 'button', class: 'btn-primary btn-primary--block' }, 'End session');
    ok.addEventListener('click', () => send('endSession', { confirmed: true }));
    const cancel = h('button', { type: 'button', class: 'btn-outline btn-outline--block' }, 'Keep going');
    cancel.addEventListener('click', close);
    return {
      el: dialog({
        title: 'End this session?',
        subtitle: `Sprint ${sprint} of ${state.session?.sprints ?? '?'} stops now.`,
        body: h('div', { class: 'dialog__text' }, 'You will see the summary with your focus time and parked thoughts. Nothing is deleted.'),
        actions: [ok, cancel],
      }),
      focus: cancel,
    };
  }

  function confirmNew(state) {
    const ok = h('button', { type: 'button', class: 'btn-primary btn-primary--block' }, 'Start new');
    ok.addEventListener('click', () => send('startNewSession', { confirmed: true }));
    const cancel = h('button', { type: 'button', class: 'btn-outline btn-outline--block' }, 'Keep going');
    cancel.addEventListener('click', close);
    return {
      el: dialog({
        title: 'Start a new session?',
        subtitle: `“${state.session?.task ?? 'This session'}” will end and be saved to Recent sessions.`,
        body: h('div', { class: 'dialog__text' }, 'Its parked thoughts stay saved.'),
        actions: [ok, cancel],
      }),
      focus: cancel,
    };
  }

  function customLength(state) {
    const current = (state.session ?? state.draft).sprintMin;
    const input = h('input', {
      class: 'field__input',
      type: 'number',
      min: String(SPRINT_LIMITS.min),
      max: String(SPRINT_LIMITS.max),
      step: '1',
      value: String(current),
      'aria-describedby': 'custom-hint',
      inputmode: 'numeric',
    });
    const form = h('form', { class: 'dialog__form' },
      h('label', { class: 'field' }, 'Minutes per sprint', input),
      h('div', { class: 'field__note', id: 'custom-hint' },
        `${SPRINT_LIMITS.min} to ${SPRINT_LIMITS.max} minutes. ${state.session ? 'Applies from the next sprint.' : ''}`),
    );
    const ok = h('button', { type: 'submit', class: 'btn-primary btn-primary--block' }, 'Set length');
    const cancel = h('button', { type: 'button', class: 'btn-outline btn-outline--block' }, 'Cancel');
    cancel.addEventListener('click', close);
    form.append(h('div', { class: 'dialog__actions' }, ok, cancel));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = Number(input.value);
      if (!Number.isFinite(value) || value < SPRINT_LIMITS.min || value > SPRINT_LIMITS.max) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      send('setSprintLength', { minutes: value });
    });
    queueMicrotask(() => input.select());
    return { el: dialog({ title: 'Custom sprint length', body: form }), focus: input };
  }

  function thoughtField(ov = {}) {
    const editing = Boolean(ov.editId);
    const input = h('input', {
      class: 'capsule__input',
      type: 'text',
      placeholder: 'Type the thought, then Enter',
      'aria-label': 'Thought',
      maxlength: '200',
      autocomplete: 'off',
    });
    if (editing) {
      input.value = ov.text ?? '';
      queueMicrotask(() => input.select());
    }
    const park = h('button', { type: 'submit', class: 'capsule__btn capsule__btn--solid' }, editing ? 'Save' : 'Park');
    const cancel = h('button', { type: 'button', class: 'capsule__btn' }, 'Cancel');
    cancel.addEventListener('click', close);
    const form = h('form', { class: 'capsule capsule--field', role: 'dialog', 'aria-label': 'Park a thought' },
      h('div', { class: 'capsule__badge' }, icons.bulb(20, 1.8)),
      h('div', { class: 'capsule__body' },
        h('div', { class: 'capsule__eyebrow' }, editing ? 'Edit thought · timer still running' : 'Park a thought · timer still running'),
        input,
      ),
      park,
      cancel,
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!input.value.trim()) {
        input.focus();
        return;
      }
      if (editing) send('editThought', { id: ov.editId, text: input.value });
      else send('parkThought', { text: input.value });
    });
    return { el: h('div', { class: 'overlay overlay--capsule' }, form), focus: input };
  }

  let listBody = null;
  function thoughtsList(state) {
    listBody = h('div', { class: 'thoughtlist' });
    const copy = h('button', { type: 'button', class: 'btn-outline' }, 'Copy all');
    copy.addEventListener('click', () => send('copyAll'));
    const clear = h('button', { type: 'button', class: 'btn-outline' }, 'Clear done');
    clear.addEventListener('click', () => send('clearDone'));
    const done = h('button', { type: 'button', class: 'btn-primary' }, 'Close');
    done.addEventListener('click', close);
    listActions = { copy, clear };
    const el = dialog({
      title: 'Parked thoughts',
      subtitle: state.session?.task,
      body: listBody,
      actions: [copy, clear, done],
      wide: true,
    });
    refreshThoughtsList(state);
    return { el, focus: done };
  }
  let listActions = null;

  function refreshThoughtsList(state) {
    if (!listBody || !state.session) return;
    const list = sessionThoughts(state.thoughts, state.session.id);
    const t = state.now ?? now();
    setChildren(listBody, list.length
      ? list.map((th) => {
          const box = h('input', { type: 'checkbox' });
          box.checked = th.done;
          box.addEventListener('change', () => send('toggleThoughtDone', { id: th.id }));
          return h('label', { class: `checklist__item${th.done ? ' is-done' : ''}` },
            box,
            h('span', { class: 'thoughtlist__text' }, th.text,
              h('span', { class: 'thoughtlist__meta' }, thoughtMeta(th, t, state.timer.sprintIndex))),
          );
        })
      : h('div', { class: 'checklist__empty' }, 'No thoughts yet. Press T to park one.'));
    if (listActions) {
      listActions.copy.disabled = !bus.isEnabled('copyAll');
      listActions.clear.disabled = !bus.isEnabled('clearDone');
    }
  }

  function help(section, state) {
    const sections = {
      gestures: {
        title: 'Gesture guide',
        body: h('div', { class: 'help' },
          h('div', { class: 'help__gestures' },
            gesture(icons.hand(20, 1.6), `Hold an open palm for ${formatHold(state.view?.palmHoldMs)}`, 'Pause or resume'),
            gesture(icons.swipe(20), 'Swipe left or right', 'Switch between focus and break'),
            gesture(icons.updown(20), 'Raise your hand to the side, then move your wrist', 'Volume. Close your hand to lock it.'),
            gesture(icons.mic(20, 1.6), 'Say “Sudden thought: …”', 'Park a thought'),
          ),
          h('div', { class: 'help__subtitle' }, 'Menu map · every command and its key'),
          menuMap(state),
        ),
      },
      voice: {
        title: 'Voice commands',
        body: h('div', { class: 'help' },
          h('p', { class: 'dialog__text' }, 'The microphone listens only for these phrases. The timer keeps running while you speak.'),
          h('ul', { class: 'help__list' },
            h('li', {}, h('strong', {}, '“Sudden thought: …”'), ' parks what you say next. Undo or Edit for 4 seconds.'),
            h('li', {}, h('strong', {}, '“Add five minutes”'), ' extends the current sprint or break.'),
            h('li', {}, h('strong', {}, '“Start 25-minute sprint” / “Start 50-minute sprint”'), ' starts a new session from Start Session.'),
          ),
          h('p', { class: 'dialog__text' }, voicePrivacy(state)),
        ),
      },
      camera: {
        title: 'Camera tips',
        body: h('div', { class: 'help' },
          h('p', { class: 'dialog__text' }, 'For reliable tracking:'),
          h('ul', { class: 'help__list' },
            h('li', {}, 'Light from the front, not behind you'),
            h('li', {}, 'Keep your whole hand inside the frame'),
            h('li', {}, 'A plain background works best'),
          ),
          h('p', { class: 'dialog__text' }, 'Video stays on this device.'),
        ),
      },
    };
    const s = sections[section] ?? sections.gestures;
    const done = h('button', { type: 'button', class: 'btn-primary' }, 'Close');
    done.addEventListener('click', close);
    return { el: dialog({ title: s.title, body: s.body, actions: [done], wide: section === 'gestures' }), focus: done };
  }

  function menuMap(state) {
    return h('div', { class: 'menumap' }, MENUS.map((_, i) => {
      const menu = resolveMenu(i, state, bus);
      return h('div', { class: 'menumap__col' },
        h('div', { class: 'menumap__title' }, menu.title),
        menu.items.filter((it) => !it.sep).map((it) =>
          h('div', { class: 'menumap__row' },
            h('span', {}, it.label),
            h('span', { class: 'menu__key' }, it.kind === 'submenu' ? '›' : it.key || ''))),
      );
    }));
  }

  // ---------- toast ----------
  let shownToast = null;
  function renderToast(toast) {
    if (toast === shownToast) return;
    shownToast = toast;
    clearTimeout(toastTimer);
    if (!toast) {
      toastEl.hidden = true;
      return;
    }
    toastEl.textContent = toast.text;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, TOAST_MS);
  }

  render(store.getState());
  const unsubscribe = store.subscribe(render);
  return () => {
    unsubscribe();
    clearTimeout(toastTimer);
    clearTimeout(capsuleTimer);
  };
}

/** The away sentence with the time in bold, as in fig 4.12. */
function awayParts(away) {
  const msg = awayMessage(away);
  const i = msg.indexOf(away.left);
  if (i < 0) return [msg];
  return [msg.slice(0, i), h('strong', {}, away.left), msg.slice(i + away.left.length)];
}

function voicePrivacy(state) {
  const mic = state.devices.mic;
  if (mic === 'unsupported') return 'This browser has no speech recognition. Use desktop Chrome for voice.';
  if (mic !== 'on') return 'The microphone is off. Turn it on with the Mic chip in the menu bar.';
  return state.devices.micLocal
    ? 'Speech is recognised on this device. Audio does not leave your computer.'
    : 'This browser recognises speech with its online service, so audio is sent to it while the mic is on. Turn the mic off with the Mic chip at any time.';
}

function gesture(icon, how, what) {
  return h('div', { class: 'help__gesture' },
    h('span', { class: 'help__icon' }, icon),
    h('div', {}, h('div', { class: 'help__how' }, how), h('div', { class: 'help__what' }, what)));
}

/** Keep Tab inside the dialog. */
function trapFocus(card) {
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const items = [...card.querySelectorAll('button:not([disabled]), input, select, textarea, [tabindex="0"]')];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = card.ownerDocument.activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  });
}
