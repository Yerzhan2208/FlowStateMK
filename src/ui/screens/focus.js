/**
 * Focus Session screen (report 4.8, fig 4.7) and its break variant (4.12, fig 4.11).
 * Built once, then updated in place from state so focus and hover survive.
 */
import { h, setText, setChildren } from '../dom.js';
import { icons } from '../icons.js';
import { remaining } from '../../core/timer.js';
import {
  formatClock,
  phaseLabel,
  ringSubtitle,
  ringFraction,
  activeSoundId,
  thoughtMeta,
  SOUNDS,
  formatHold,
} from '../../core/display.js';
import { sessionThoughts } from '../../core/session.js';

const PANEL_THOUGHTS = 4; // the rest are behind All (L)
const NEW_THOUGHT_MS = 30_000;

const R = 164;
const CIRC = 2 * Math.PI * R;

export function mountFocusScreen(root, { store, bus, now }) {
  const dispatch = (name, args) => () => bus.dispatch(name, args, { source: 'pointer' });

  // Phase pill
  const pillIcon = h('span', { class: 'pill__icon' });
  const pillText = h('span');
  const pill = h('div', { class: 'pill', role: 'status', 'aria-live': 'polite' }, pillIcon, pillText);

  // Ring
  const progress = svgEl('circle', {
    class: 'ring__progress',
    cx: 180, cy: 180, r: R,
    'stroke-dasharray': CIRC.toFixed(1),
    transform: 'rotate(-90 180 180)',
  });
  const ringSvg = svgEl('svg', { width: 360, height: 360, viewBox: '0 0 360 360', 'aria-hidden': 'true' },
    svgEl('circle', { class: 'ring__track', cx: 180, cy: 180, r: R }),
    progress,
  );
  const time = h('div', { class: 'ring__time' });
  const subtitle = h('div', { class: 'ring__subtitle' });
  const ring = h('div', { class: 'ring', role: 'timer' }, ringSvg, h('div', { class: 'ring__text' }, time, subtitle));

  // Command buttons
  const addBtn = h('button', { class: 'btn-secondary', type: 'button', onclick: dispatch('addFiveMinutes') },
    icons.plus(), '5 min');
  const pauseBtn = h('button', { class: 'btn-pause', type: 'button', onclick: dispatch('togglePause') });
  // Hold ring: fills while an open palm is held (1 s), the gesture's feedback (CLAUDE.md).
  const HOLD_R = 46;
  const HOLD_C = 2 * Math.PI * HOLD_R;
  const holdArc = svgEl('circle', {
    class: 'hold__arc', cx: 50, cy: 50, r: HOLD_R,
    'stroke-dasharray': HOLD_C.toFixed(1), 'stroke-dashoffset': HOLD_C.toFixed(1),
    transform: 'rotate(-90 50 50)',
  });
  const holdRing = svgEl('svg', { class: 'hold', width: 100, height: 100, viewBox: '0 0 100 100', 'aria-hidden': 'true' }, holdArc);
  const pauseCaption = h('span', { class: 'cmd__caption cmd__caption--strong' });
  const switchBtn = h('button', { class: 'btn-secondary', type: 'button' });
  const switchCaption = h('span', { class: 'cmd__caption' });
  switchBtn.addEventListener('click', () => {
    const s = store.getState();
    bus.dispatch(s.timer.phase === 'break' ? 'switchToFocus' : 'switchToBreak', {}, { source: 'pointer' });
  });
  const commands = h('div', { class: 'commands' },
    h('div', { class: 'cmd cmd--secondary' }, addBtn, h('span', { class: 'cmd__caption' }, 'Key: +')),
    h('div', { class: 'cmd' }, h('div', { class: 'pause-wrap' }, holdRing, pauseBtn), pauseCaption),
    h('div', { class: 'cmd cmd--secondary' }, switchBtn, switchCaption),
  );

  // Sound panel
  const soundPct = h('div', { class: 'panel__value' });
  const soundIcon = h('span', { class: 'sound__icon' });
  const soundName = h('span');
  const slider = h('input', {
    class: 'slider', type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Volume',
  });
  slider.addEventListener('input', () => bus.dispatch('setVolume', { value: Number(slider.value) }, { source: 'pointer' }));
  const soundHint = h('div', { class: 'panel__hint' });
  const soundPanel = h('section', { class: 'panel sound', 'aria-label': 'Sound' },
    h('div', { class: 'panel__head' }, h('div', { class: 'eyebrow' }, 'Sound'), soundPct),
    h('div', { class: 'sound__name' }, soundIcon, soundName),
    slider,
    soundHint,
  );

  // Thoughts panel
  const thoughtsTitle = h('span');
  const thoughtList = h('div', { class: 'thoughts__list' });
  const thoughtsPanel = h('aside', { class: 'thoughts', 'aria-label': 'Parked thoughts' },
    h('div', { class: 'thoughts__head' },
      h('div', { class: 'eyebrow eyebrow--icon' }, icons.bulb(), thoughtsTitle),
      h('a', {
        href: '#',
        class: 'thoughts__all',
        onclick: (e) => {
          e.preventDefault();
          bus.dispatch('showThoughts', {}, { source: 'pointer' });
        },
      }, 'All (L)'),
    ),
    thoughtList,
  );

  // Bottom: gesture hint bar (focus) or break note
  const palmHintText = h('span', {}, 'Hold palm 1 s · pause');
  const palmHint = hint(icons.hand(16, 1.6), palmHintText);
  const hintBar = h('footer', { class: 'hintbar' },
    h('div', { class: 'hintbar__inner' },
      palmHint,
      hint(icons.swipe(), 'Swipe · break'),
      hint(icons.updown(), 'Wrist height · volume'),
      hint(icons.mic(16, 1.6), '“Sudden thought…” · park idea'),
    ),
  );
  const breakNote = h('div', { class: 'break-note', role: 'status' },
    h('span', { class: 'break-note__icon' }, icons.bell()),
    h('span', { class: 'break-note__text' }),
  );
  const breakNoteText = breakNote.querySelector('.break-note__text');

  const screen = h('div', { class: 'focus-screen' },
    h('div', { class: 'focus-screen__center' }, pill, ring, commands),
    soundPanel, thoughtsPanel,
    h('div', { class: 'focus-screen__bottom' }, hintBar, breakNote),
  );
  root.replaceChildren(screen);

  // ---- rendering ----
  let last = {};
  function render(state) {
    const { timer, session } = state;
    const t = now();
    const isBreak = timer.phase === 'break';
    const active = timer.phase === 'focus' || isBreak;

    // pill + ring
    if (last.phaseKey !== `${timer.phase}|${timer.paused}`) {
      setChildren(pillIcon, isBreak ? icons.cup() : icons.target());
      last.phaseKey = `${timer.phase}|${timer.paused}`;
    }
    setText(pillText, phaseLabel(timer, session));
    setText(palmHintText, `Hold palm ${formatHold(state.view.palmHoldMs)} · pause`);
    const left = remaining(timer, t);
    setText(time, formatClock(left));
    setText(subtitle, ringSubtitle(timer, session?.task));
    progress.setAttribute('stroke-dashoffset', (CIRC * (1 - ringFraction(timer, t))).toFixed(1));
    ring.setAttribute('aria-label', `${formatClock(left)} ${ringSubtitle(timer, session?.task)}`);

    // pause / resume (label and icon change, not only colour)
    const pausedNow = timer.paused;
    if (last.paused !== pausedNow) {
      setChildren(pauseBtn, pausedNow ? icons.play() : icons.pause());
      pauseBtn.setAttribute('aria-label', pausedNow ? 'Resume' : 'Pause');
      setText(pauseCaption, pausedNow ? 'Resume · Space' : 'Pause · Space');
      last.paused = pausedNow;
    }

    // Break <-> Focus now
    if (last.isBreak !== isBreak) {
      setChildren(switchBtn, isBreak ? icons.target(16) : icons.hourglass(), isBreak ? 'Focus now' : 'Break');
      setText(switchCaption, isBreak ? 'Key: F' : 'Key: B');
      last.isBreak = isBreak;
    }
    const palm = active ? state.gesture?.palm ?? 0 : 0;
    holdArc.setAttribute('stroke-dashoffset', (HOLD_C * (1 - palm)).toFixed(1));
    holdRing.classList.toggle('is-active', palm > 0);

    addBtn.disabled = !active;
    pauseBtn.disabled = !active;
    switchBtn.disabled = !active;

    // sound panel
    const soundId = activeSoundId(state);
    if (last.soundId !== soundId) {
      setChildren(soundIcon, soundId === 'rain' ? icons.rain() : icons.waves());
      setText(soundName, SOUNDS[soundId]);
      last.soundId = soundId;
    }
    const vol = state.sound.muted ? 0 : state.sound.volume;
    setText(soundPct, state.sound.muted ? 'Muted' : `${vol}%`);
    if (document.activeElement !== slider) slider.value = String(vol);
    slider.style.setProperty('--fill', `${vol}%`);
    setText(soundHint, isBreak ? 'Switches automatically for breaks' : 'Raise or lower your hand, or drag the slider');

    // thoughts (newest first)
    const minute = Math.floor(t / 60_000); // "2 min ago" needs a refresh each minute
    const fresh = Math.floor(t / NEW_THOUGHT_MS);
    if (last.thoughts !== state.thoughts || last.sprint !== timer.sprintIndex || last.minute !== minute
      || last.capsule !== state.ui.capsule || last.fresh !== fresh) {
      last.capsule = state.ui.capsule;
      last.fresh = fresh;
      renderThoughts(state, t);
      last.thoughts = state.thoughts;
      last.sprint = timer.sprintIndex;
      last.minute = minute;
    }

    // bottom area
    hintBar.hidden = isBreak || !state.view.hints;
    breakNote.hidden = !isBreak;
    if (isBreak) {
      const chime = state.session?.options?.chime !== false;
      setText(breakNoteText, `${chime ? 'A soft chime plays 30 s before focus resumes. ' : ''}Swipe left to return early.`);
    }
  }

  function renderThoughts(state, t) {
    const list = state.session ? sessionThoughts(state.thoughts, state.session.id) : [];
    setText(thoughtsTitle, `Thoughts · ${list.length}`);
    setChildren(
      thoughtList,
      list.length === 0
        ? h('div', { class: 'thoughts__empty' }, 'Press T or say “Sudden thought…” to park one here.')
        : list.slice(0, PANEL_THOUGHTS).map((th, i) => {
            // The newest thought, parked in the last 30 s, is outlined (fig 4.10).
            const isNew = i === 0 && (state.ui.capsule?.thoughtId === th.id || t - th.createdAt < NEW_THOUGHT_MS);
            const old = !isNew && th.sprintIndex && th.sprintIndex !== state.timer.sprintIndex;
            return h('div', { class: `thought${old ? ' thought--old' : ''}${isNew ? ' thought--new' : ''}` },
              th.text,
              h('div', { class: `thought__meta${isNew ? ' thought__meta--new' : ''}` },
                isNew ? 'New · just parked' : thoughtMeta(th, t, state.timer.sprintIndex)),
            );
          }),
    );
  }

  render(store.getState());
  return store.subscribe(render);
}

function hint(icon, text) {
  return h('div', { class: 'hintbar__item' }, icon, text);
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}
