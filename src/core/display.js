/**
 * Pure helpers that turn state into the words and numbers shown on screen.
 * Kept separate from the DOM so the copy can be unit-tested against the
 * reference screens.
 */
import { remaining } from './timer.js';

export const SOUNDS = Object.freeze({
  brown: 'Brown noise',
  rain: 'Rainfall',
  pink: 'Pink noise',
  binaural: 'Binaural beats',
  none: 'No sound',
});

export const BREAK_TASK = 'stand up and stretch';

/** 1122000 -> "18:42". Rounds up so the display never shows 00:00 while time is left. */
export function formatClock(ms) {
  const totalS = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalS / 60);
  const s = totalS % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Text of the pill above the ring. Shown upper-case by CSS. */
export function phaseLabel(timer, plan) {
  const of = `${timer.sprintIndex} of ${plan?.sprints ?? '?'}`;
  switch (timer.phase) {
    case 'focus':
      return timer.paused ? `Paused · Sprint ${of}` : `Focus · Sprint ${of}`;
    case 'break':
      return timer.paused ? `Paused · Break after sprint ${of}` : `Break · After sprint ${of}`;
    case 'finished':
      return 'Session complete';
    default:
      return 'Ready';
  }
}

/** Line under the time inside the ring. */
export function ringSubtitle(timer, task) {
  const what = timer.phase === 'break' ? BREAK_TASK : task || 'Focus';
  if (timer.paused) return `paused · ${what}`;
  if (timer.phase === 'focus' || timer.phase === 'break') return `left of ${formatClock(timer.durationMs)} · ${what}`;
  return what;
}

/** Fraction of the ring still drawn (1 = full, 0 = empty). */
export function ringFraction(timer, now) {
  if (!timer.durationMs) return timer.phase === 'finished' ? 0 : 1;
  return Math.min(1, Math.max(0, remaining(timer, now) / timer.durationMs));
}

/** The sound that should be playing: breaks switch to rainfall (report 4.12), unless sound is off. */
export function activeSoundId(state) {
  if (state.sound.id === 'none') return 'none';
  return state.timer.phase === 'break' ? 'rain' : state.sound.id;
}

const DAY = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** today / yesterday / Monday / last week / 3 Mar, as on the Recent sessions list. */
export function recentLabel(ts, now) {
  const startOf = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const days = Math.round((startOf(now) - startOf(ts)) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return WEEKDAYS[new Date(ts).getDay()];
  if (days < 14) return 'last week';
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "4 × 25 min · Brown noise · yesterday" */
export function sessionLine(record, now) {
  const sound = SOUNDS[record.sound] ?? SOUNDS.brown;
  return `${record.sprints} × ${record.sprintMin} min · ${sound} · ${recentLabel(record.startedAt, now)}`;
}

/** 115 -> "1 h 55 min", 45 -> "45 min" */
export function formatMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "Ends about 12:10 · total 1 h 55 min" */
export function endsAbout(totalMinutes, now, locale) {
  const end = new Date(now + totalMinutes * 60_000);
  const time = end.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return `Ends about ${time} · total ${formatMinutes(totalMinutes)}`;
}

/** "2 min ago · voice" / "Sprint 1" for thought cards. */
export function thoughtMeta(thought, now, currentSprint) {
  if (thought.sprintIndex && thought.sprintIndex !== currentSprint) return `Sprint ${thought.sprintIndex}`;
  const mins = Math.floor((now - thought.createdAt) / 60_000);
  const ago = mins < 1 ? 'just now' : `${mins} min ago`;
  return thought.source ? `${ago} · ${thought.source}` : ago;
}

/** Palm-hold choices (report Table 7: 1.0 s, adjustable) and how they read: "1 s", "1.5 s". */
export const PALM_HOLD_OPTIONS = [700, 1000, 1500];
export function formatHold(ms) {
  const s = Math.round((ms ?? 1000) / 100) / 10;
  return `${s} s`;
}
