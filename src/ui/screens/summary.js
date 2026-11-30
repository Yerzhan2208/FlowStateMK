/**
 * Session Summary (report 4.15, fig 4.14, F8-Summary.html).
 */
import { h, setText, setChildren } from '../dom.js';
import { buildSummary, formatDuration } from '../../core/summary.js';
import { sessionThoughts } from '../../core/session.js';

export function mountSummaryScreen(root, { store, bus }) {
  const send = (name, args = {}) => bus.dispatch(name, args, { source: 'pointer' });

  const doneBtn = h('button', { type: 'button', class: 'btn-outline btn-outline--md' }, 'Done for now');
  const againBtn = h('button', { type: 'button', class: 'btn-primary btn-primary--md' }, 'Start another session');
  doneBtn.addEventListener('click', () => send('goToStart'));
  againBtn.addEventListener('click', () => {
    send('goToStart');
    root.ownerDocument.querySelector('.newsession input[name="task"]')?.focus();
  });

  const taskLine = h('div', { class: 'eyebrow' });
  const statFocus = h('div', { class: 'stat__value' });
  const statSprints = h('div', { class: 'stat__value' });
  const statThoughts = h('div', { class: 'stat__value' });
  const sprintsLabel = h('div', { class: 'stat__label' });
  const thoughtsLabel = h('div', { class: 'stat__label' });
  const bar = h('div', { class: 'timeline__bar', role: 'img' });
  const note = h('div', { class: 'summary__note' });

  const copyBtn = h('button', { type: 'button', class: 'linklike' }, 'Copy all');
  copyBtn.addEventListener('click', () => send('copyAll'));
  const list = h('div', { class: 'checklist' });

  const screen = h('div', { class: 'summary-screen' },
    h('header', { class: 'summary__head' },
      h('div', {},
        h('div', { class: 'eyebrow eyebrow--accent' }, 'Session complete'),
        h('h1', { class: 'summary__title' }, 'Nice, steady work.'),
      ),
      h('div', { class: 'summary__actions' }, doneBtn, againBtn),
    ),
    h('div', { class: 'summary__grid' },
      h('section', { class: 'card summary__card', 'aria-label': 'Session' },
        taskLine,
        h('div', { class: 'stats' },
          h('div', {}, statFocus, h('div', { class: 'stat__label' }, 'focused')),
          h('div', {}, statSprints, sprintsLabel),
          h('div', {}, statThoughts, thoughtsLabel),
        ),
        h('div', { class: 'timeline' },
          h('div', { class: 'timeline__title' }, 'Timeline'),
          bar,
          h('div', { class: 'legend' },
            legend('focus', 'Focus'), legend('break', 'Break'), legend('early', 'Ended early')),
        ),
        note,
      ),
      h('section', { class: 'card summary__card summary__card--thoughts', 'aria-labelledby': 'parked-title' },
        h('div', { class: 'checklist__head' },
          h('div', { class: 'eyebrow', id: 'parked-title' }, 'Parked thoughts to deal with'),
          copyBtn,
        ),
        list,
      ),
    ),
  );
  root.replaceChildren(screen);

  let lastRecord = null;
  let lastThoughts = null;
  function render(state) {
    const record = state.history.find((r) => r.id === state.lastSummaryId);
    if (!record) return;
    if (record === lastRecord && state.thoughts === lastThoughts) return; // ignore clock ticks
    lastRecord = record;
    lastThoughts = state.thoughts;
    const thoughts = sessionThoughts(state.thoughts, record.id).reverse(); // in the order they were parked

    const s = buildSummary(record, thoughts);
    setText(taskLine, record.task);
    setText(statFocus, formatDuration(s.focusedMs));
    setText(statSprints, String(s.sprints));
    setText(sprintsLabel, s.sprints === 1 ? 'sprint' : 'sprints');
    setText(statThoughts, String(s.thoughtCount));
    setText(thoughtsLabel, s.thoughtCount === 1 ? 'thought parked' : 'thoughts parked');

    const names = { focus: 'Focus', break: 'Break', early: 'Ended early' };
    setChildren(bar, s.timeline.map((b) =>
      h('div', { class: `timeline__block timeline__block--${b.kind}`, style: `flex: ${b.ms}`, title: `${names[b.kind]} · ${formatDuration(b.ms)}` })));
    bar.setAttribute('aria-label', s.timeline.length
      ? `Timeline: ${s.timeline.map((b) => `${names[b.kind]} ${formatDuration(b.ms)}`).join(', ')}`
      : 'Timeline: no completed blocks');
    setText(note, s.narrative);

    copyBtn.disabled = thoughts.length === 0;
    setChildren(list, thoughts.length
      ? thoughts.map((t) => {
          const box = h('input', { type: 'checkbox' });
          box.checked = t.done;
          box.addEventListener('change', () => send('toggleThoughtDone', { id: t.id }));
          return h('label', { class: `checklist__item${t.done ? ' is-done' : ''}` }, box, h('span', {}, t.text));
        })
      : h('div', { class: 'checklist__empty' }, 'No thoughts were parked this session.'));
  }

  render(store.getState());
  againBtn.focus({ preventScroll: true });
  return store.subscribe(render);
}

function legend(kind, text) {
  return h('span', { class: 'legend__item' }, h('span', { class: `legend__swatch timeline__block--${kind}` }), text);
}
