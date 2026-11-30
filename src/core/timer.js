/**
 * Timer state machine (pure: no DOM, no clock of its own).
 *
 *   idle ─start─▶ focus(1) ─expire─▶ break(1) ─expire─▶ focus(2) … focus(N) ─expire─▶ finished
 *   focus ─switchToBreak (B)─▶ break        (sprint marked "ended early")
 *   break ─switchToFocus (F) / skipBreak (S)─▶ next focus, or finished after the last sprint
 *   any running block ─end─▶ finished
 *   paused is a flag on a running focus/break block.
 *
 * Time is stored as an absolute end time (endsAt) while running and as
 * remainingMs while paused. Background tabs throttle timers, so the clock
 * can call tick() late; tick() catches up across several blocks if needed.
 *
 * Every transition returns { timer, events }. Events feed the session log
 * (Summary timeline in Phase 2).
 */

const MINUTE = 60_000;

/** Session plan: what the user chose on Start Session. */
export function makePlan({ sprintMin = 25, sprints = 4, breakMin = 5 } = {}) {
  return { sprintMin, sprints, breakMin };
}

export function createTimer() {
  return {
    phase: 'idle',
    paused: false,
    sprintIndex: 0,
    durationMs: 0,
    endsAt: null,
    remainingMs: 0,
    startedAt: null,
  };
}

export function isRunning(timer) {
  return timer.phase === 'focus' || timer.phase === 'break';
}

/** Milliseconds left in the current block. */
export function remaining(timer, now) {
  if (!isRunning(timer)) return 0;
  return timer.paused ? timer.remainingMs : Math.max(0, timer.endsAt - now);
}

function block(phase, sprintIndex, durationMs, start) {
  return {
    phase,
    paused: false,
    sprintIndex,
    durationMs,
    endsAt: start + durationMs,
    remainingMs: durationMs,
    startedAt: start,
  };
}

function finished(sprintIndex) {
  return { ...createTimer(), phase: 'finished', sprintIndex };
}

function blockEnd(timer, end, early) {
  return { type: 'blockEnd', phase: timer.phase, sprint: timer.sprintIndex, start: timer.startedAt, end, early };
}

function blockStart(timer) {
  return { type: 'blockStart', phase: timer.phase, sprint: timer.sprintIndex, at: timer.startedAt };
}

/** What follows the current block. `at` is when the next block starts. */
function following(timer, plan, at) {
  if (timer.phase === 'focus') {
    if (timer.sprintIndex >= plan.sprints) return finished(timer.sprintIndex);
    return block('break', timer.sprintIndex, plan.breakMin * MINUTE, at);
  }
  // after a break
  if (timer.sprintIndex >= plan.sprints) return finished(timer.sprintIndex);
  return block('focus', timer.sprintIndex + 1, plan.sprintMin * MINUTE, at);
}

function withStart(next, events) {
  if (isRunning(next)) events.push(blockStart(next));
  else events.push({ type: 'finished', at: events.at(-1)?.end ?? null });
  return { timer: next, events };
}

export function start(plan, now) {
  const timer = block('focus', 1, plan.sprintMin * MINUTE, now);
  return { timer, events: [{ type: 'sessionStart', at: now }, blockStart(timer)] };
}

export function pause(timer, now) {
  if (!isRunning(timer) || timer.paused) return { timer, events: [] };
  return {
    timer: { ...timer, paused: true, remainingMs: remaining(timer, now), endsAt: null },
    events: [{ type: 'pause', at: now }],
  };
}

export function resume(timer, now) {
  if (!isRunning(timer) || !timer.paused) return { timer, events: [] };
  return {
    timer: { ...timer, paused: false, endsAt: now + timer.remainingMs },
    events: [{ type: 'resume', at: now }],
  };
}

export function togglePause(timer, now) {
  return timer.paused ? resume(timer, now) : pause(timer, now);
}

/** Extends the current block (focus or break). Works while paused too. */
export function addMinutes(timer, minutes, now) {
  if (!isRunning(timer)) return { timer, events: [] };
  const ms = minutes * MINUTE;
  const next = { ...timer, durationMs: timer.durationMs + ms };
  if (timer.paused) next.remainingMs = timer.remainingMs + ms;
  else next.endsAt = timer.endsAt + ms;
  return { timer: next, events: [{ type: 'extend', minutes, at: now }] };
}

/**
 * Going back to focus within this long after an early break restores the
 * interrupted sprint instead of starting the next one, so an accidental
 * swipe or B is easy to reverse (Golden Rule 6).
 */
export const RESTORE_WINDOW_MS = 10_000;

/** B: end the current sprint early and start its break. */
export function switchToBreak(timer, plan, now) {
  if (timer.phase !== 'focus') return { timer, events: [] };
  const next = {
    ...block('break', timer.sprintIndex, plan.breakMin * MINUTE, now),
    interrupted: { remainingMs: remaining(timer, now), durationMs: timer.durationMs, at: now },
  };
  return withStart(next, [blockEnd(timer, now, true)]);
}

/** F: end the break now and start the next sprint (or restore the one just interrupted). */
export function switchToFocus(timer, plan, now) {
  if (timer.phase !== 'break') return { timer, events: [] };
  const back = timer.interrupted;
  if (back && now - back.at <= RESTORE_WINDOW_MS && back.remainingMs > 0) {
    const restored = {
      ...block('focus', timer.sprintIndex, back.durationMs, now),
      endsAt: now + back.remainingMs,
      remainingMs: back.remainingMs,
      restored: true,
    };
    return withStart(restored, [blockEnd(timer, now, true), { type: 'restoreSprint', sprint: timer.sprintIndex, at: now }]);
  }
  return withStart(following(timer, plan, now), [blockEnd(timer, now, true)]);
}

/** S: skip the break and start the next sprint (never restores). */
export function skipBreak(timer, plan, now) {
  if (timer.phase !== 'break') return { timer, events: [] };
  const result = withStart(following(timer, plan, now), [blockEnd(timer, now, true)]);
  if (result.timer !== timer) result.events.unshift({ type: 'skipBreak', at: now });
  return result;
}

export function end(timer, now) {
  if (!isRunning(timer)) return { timer, events: [] };
  return withStart(finished(timer.sprintIndex), [blockEnd(timer, now, true)]);
}

/**
 * Advances past every block whose end time has passed. Each new block
 * starts exactly when the previous one ended, so a late tick loses no time.
 */
export function tick(timer, plan, now) {
  let current = timer;
  const events = [];
  let guard = 0;
  while (isRunning(current) && !current.paused && now >= current.endsAt && guard++ < 1000) {
    const endAt = current.endsAt;
    events.push(blockEnd(current, endAt, false));
    current = following(current, plan, endAt);
    if (isRunning(current)) events.push(blockStart(current));
    else events.push({ type: 'finished', at: endAt });
  }
  return { timer: current, events };
}
