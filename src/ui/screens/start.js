/**
 * Start Session (report 4.7, fig 4.6, F3-Start.html).
 * Left: most-recently-used sessions, each with Start (repeats that setup).
 * Right: new-session form bound to state.draft through the bus.
 */
import { h, setText, setChildren } from '../dom.js';
import { SOUNDS, sessionLine, endsAbout } from '../../core/display.js';
import { plannedMinutes } from '../../core/session.js';

const RECENT_COUNT = 3;
const PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l11-7z"/></svg>';
const CHEVRON_DOWN =
  '<svg class="select__chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

export function mountStartScreen(root, { store, bus, now }) {
  const send = (name, args = {}) => bus.dispatch(name, args, { source: 'pointer' });

  // ---------- recent sessions ----------
  const recentList = h('div', { class: 'recent__list' });
  const recent = h('section', { class: 'recent', 'aria-labelledby': 'recent-title' },
    h('div', {},
      h('div', { class: 'eyebrow eyebrow--accent' }, 'Recent sessions'),
      h('h1', { class: 'start__title', id: 'recent-title' }, 'Pick up where you left off'),
    ),
    recentList,
    h('div', { class: 'recent__voice' }, 'Or say “Start 50-minute sprint”'),
  );

  // ---------- new session form ----------
  const task = h('input', {
    class: 'field__input',
    type: 'text',
    name: 'task',
    placeholder: 'e.g. Linear algebra problem set',
    autocomplete: 'off',
    maxlength: '80',
  });
  task.addEventListener('input', () => send('updateDraft', { task: task.value }));

  const lengthRadios = [25, 50].map((m) => {
    const input = h('input', { type: 'radio', name: 'sprintLen', value: String(m) });
    input.addEventListener('change', () => send('setSprintLength', { minutes: m }));
    return { m, input, label: h('label', { class: 'choice' }, input, `${m} minutes`) };
  });
  const customNote = h('div', { class: 'field__note' });

  const count = h('span', { class: 'spin__value', 'aria-live': 'polite' });
  const fewer = h('button', { type: 'button', class: 'spin__btn', 'aria-label': 'Fewer sprints' }, '−');
  const more = h('button', { type: 'button', class: 'spin__btn', 'aria-label': 'More sprints' }, '+');
  fewer.addEventListener('click', () => send('updateDraft', { sprints: store.getState().draft.sprints - 1 }));
  more.addEventListener('click', () => send('updateDraft', { sprints: store.getState().draft.sprints + 1 }));
  const breakNote = h('div', { class: 'field__note' });

  const sound = h('select', { class: 'select', id: 'soundscape' },
    ['brown', 'rain', 'pink', 'binaural', 'none'].map((id) => h('option', { value: id }, SOUNDS[id])));
  sound.addEventListener('change', () => send('selectSound', { id: sound.value }));

  const optPresence = h('input', { type: 'checkbox' });
  const optChime = h('input', { type: 'checkbox' });
  optPresence.addEventListener('change', () => send('updateDraft', { options: { presence: optPresence.checked } }));
  optChime.addEventListener('change', () => send('updateDraft', { options: { chime: optChime.checked } }));

  const ends = h('div', { class: 'start__ends' });
  const startBtn = h('button', { type: 'submit', class: 'btn-primary btn-primary--lg' }, PLAY, 'Start focusing');

  const form = h('form', { class: 'newsession', 'aria-labelledby': 'new-title', novalidate: true },
    h('h2', { class: 'newsession__title', id: 'new-title' }, 'New session'),
    h('label', { class: 'field' }, 'What are you working on?', task),
    h('div', { class: 'grid2' },
      h('fieldset', { class: 'field field--set' },
        h('legend', { class: 'field__legend' }, 'Sprint length'),
        lengthRadios.map((r) => r.label),
        customNote,
      ),
      h('div', { class: 'field' },
        h('span', { class: 'field__label', id: 'sprints-label' }, 'Number of sprints'),
        h('div', { class: 'spin', role: 'group', 'aria-labelledby': 'sprints-label' }, fewer, count, more),
        breakNote,
      ),
    ),
    h('div', { class: 'grid2' },
      h('div', { class: 'field' },
        h('label', { class: 'field__label', for: 'soundscape' }, 'Soundscape'),
        h('div', { class: 'select__wrap' }, sound, CHEVRON_DOWN),
      ),
      h('div', { class: 'field' },
        h('div', { class: 'field__label' }, 'Options ', h('span', { class: 'field__optional' }, '(optional)')),
        h('label', { class: 'check' }, optPresence, 'Pause when I step away'),
        h('label', { class: 'check' }, optChime, 'Soft chime at the end'),
      ),
    ),
    h('div', { class: 'newsession__footer' }, ends, startBtn),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    send('startSession');
  });

  const screen = h('div', { class: 'start-screen' }, recent, form);
  root.replaceChildren(screen);

  // ---------- render ----------
  let lastHistory = null;
  let lastMinute = -1;
  function render(state) {
    const d = state.draft;
    if (document.activeElement !== task && task.value !== d.task) task.value = d.task;
    for (const r of lengthRadios) {
      r.input.checked = d.sprintMin === r.m;
      r.label.classList.toggle('is-checked', d.sprintMin === r.m);
    }
    setText(customNote, d.sprintMin !== 25 && d.sprintMin !== 50 ? `Custom: ${d.sprintMin} minutes (Session › Sprint length)` : '');
    setText(count, String(d.sprints));
    fewer.disabled = d.sprints <= 1;
    more.disabled = d.sprints >= 8;
    setText(breakNote, d.sprints > 1 ? `${d.breakMin}-minute break after each sprint` : 'One sprint, no break');
    if (sound.value !== d.sound) sound.value = d.sound;
    optPresence.checked = Boolean(d.options.presence);
    optChime.checked = Boolean(d.options.chime);

    const t = state.now ?? now();
    const minute = Math.floor(t / 60_000);
    if (minute !== lastMinute || ends.dataset.key !== `${d.sprintMin}|${d.sprints}|${d.breakMin}`) {
      setText(ends, endsAbout(plannedMinutes(d), t));
      ends.dataset.key = `${d.sprintMin}|${d.sprints}|${d.breakMin}`;
    }

    if (state.history !== lastHistory || minute !== lastMinute) {
      renderRecent(state.history, t);
      lastHistory = state.history;
    }
    lastMinute = minute;
  }

  function renderRecent(history, t) {
    const items = history.slice(0, RECENT_COUNT);
    if (!items.length) {
      setChildren(recentList, h('div', { class: 'recent__empty' }, 'Your recent sessions will appear here. Set one up on the right to begin.'));
      return;
    }
    setChildren(recentList, items.map((rec, i) => {
      const btn = h('button', { type: 'button', class: i === 0 ? 'btn-primary' : 'btn-outline', 'aria-label': `Start ${rec.task} again` }, 'Start');
      btn.addEventListener('click', () => send('startSession', {
        task: rec.task, sprintMin: rec.sprintMin, sprints: rec.sprints, breakMin: rec.breakMin,
        sound: rec.sound, options: rec.options,
      }));
      return h('div', { class: `recent__item${i === 0 ? ' recent__item--top' : ''}` },
        h('div', { class: 'recent__text' },
          h('div', { class: 'recent__task' }, rec.task),
          h('div', { class: 'recent__meta' }, sessionLine(rec, t)),
        ),
        btn,
      );
    }));
  }

  render(store.getState());
  // Put the cursor in the task field when there is nothing to pick up.
  if (!store.getState().history.length) task.focus({ preventScroll: true });
  return store.subscribe(render);
}
