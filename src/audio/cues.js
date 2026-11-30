/**
 * When should sound change? (pure, from two consecutive states)
 *
 * - The soundscape plays only while a session is running and not paused.
 *   Breaks switch to rainfall (report 4.12) unless sound is "No sound".
 * - A soft chime 30 s before a break ends, and when a sprint ends on its
 *   own (report 4.12, Start Session option "Soft chime at the end").
 */
import { remaining, isRunning } from '../core/timer.js';
import { activeSoundId } from '../core/display.js';

export const CHIME_BEFORE_BREAK_END_MS = 30_000;
const EXPIRY_SLACK_MS = 1500; // a block that had <= this left ended on its own

/** What should be audible now: a sound id, or null for silence. */
export function audibleSound(state) {
  if (!state.session || !isRunning(state.timer) || state.timer.paused) return null;
  const id = activeSoundId(state);
  return id === 'none' ? null : id;
}

/**
 * Chimes to play for the change prev -> next at time `now`.
 * Returns an array of 'sprintEnd' | 'breakEnding'.
 */
export function chimeCues(prev, next, now) {
  const cues = [];
  const chimeOn = (s) => s.session?.options?.chime !== false;

  // Sprint ended on its own: focus -> anything else, with no time left.
  const pt = prev.timer;
  if (pt.phase === 'focus' && !pt.paused && chimeOn(prev)) {
    const left = remaining(pt, now);
    const moved = next.timer.phase !== 'focus' || next.timer.sprintIndex !== pt.sprintIndex || !next.session;
    if (moved && left <= EXPIRY_SLACK_MS) cues.push('sprintEnd');
  }

  // 30 s left in a break: crossed the threshold between two ticks.
  const nt = next.timer;
  if (nt.phase === 'break' && !nt.paused && chimeOn(next) && pt.phase === 'break' && pt.startedAt === nt.startedAt) {
    const before = remaining(pt, prev.now ?? now);
    const after = remaining(nt, now);
    if (before > CHIME_BEFORE_BREAK_END_MS && after <= CHIME_BEFORE_BREAK_END_MS && after > 0) cues.push('breakEnding');
  }
  return cues;
}
