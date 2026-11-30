import { describe, it, expect } from 'vitest';
import * as T from '../src/core/timer.js';

const MIN = 60_000;
const plan = T.makePlan({ sprintMin: 25, sprints: 2, breakMin: 5 });

function started(at = 0) {
  return T.start(plan, at).timer;
}

describe('start', () => {
  it('begins focus sprint 1 with the full sprint length', () => {
    const { timer, events } = T.start(plan, 1000);
    expect(timer).toMatchObject({ phase: 'focus', sprintIndex: 1, paused: false, durationMs: 25 * MIN });
    expect(T.remaining(timer, 1000)).toBe(25 * MIN);
    expect(events.map((e) => e.type)).toEqual(['sessionStart', 'blockStart']);
  });
});

describe('pause / resume', () => {
  it('freezes the remaining time while paused', () => {
    const t = T.pause(started(0), 10 * MIN).timer;
    expect(t.paused).toBe(true);
    expect(T.remaining(t, 10 * MIN)).toBe(15 * MIN);
    expect(T.remaining(t, 99 * MIN)).toBe(15 * MIN);
  });

  it('resumes from where it paused', () => {
    let t = T.pause(started(0), 10 * MIN).timer;
    t = T.resume(t, 50 * MIN).timer;
    expect(T.remaining(t, 50 * MIN)).toBe(15 * MIN);
    expect(T.remaining(t, 55 * MIN)).toBe(10 * MIN);
  });

  it('togglePause flips between the two', () => {
    let t = T.togglePause(started(0), MIN).timer;
    expect(t.paused).toBe(true);
    t = T.togglePause(t, 2 * MIN).timer;
    expect(t.paused).toBe(false);
  });

  it('a paused timer does not expire on tick', () => {
    const t = T.pause(started(0), MIN).timer;
    expect(T.tick(t, plan, 999 * MIN).timer).toBe(t);
  });

  it('does nothing when idle', () => {
    const idle = T.createTimer();
    expect(T.togglePause(idle, 0).timer).toBe(idle);
  });
});

describe('addMinutes', () => {
  it('adds to the remaining time and the total while running', () => {
    const t = T.addMinutes(started(0), 5, 10 * MIN).timer;
    expect(T.remaining(t, 10 * MIN)).toBe(20 * MIN);
    expect(t.durationMs).toBe(30 * MIN);
  });

  it('adds while paused', () => {
    let t = T.pause(started(0), 10 * MIN).timer;
    t = T.addMinutes(t, 5, 10 * MIN).timer;
    expect(T.remaining(t, 10 * MIN)).toBe(20 * MIN);
  });

  it('extends a break too', () => {
    let t = T.switchToBreak(started(0), plan, MIN).timer;
    t = T.addMinutes(t, 5, MIN).timer;
    expect(T.remaining(t, MIN)).toBe(10 * MIN);
  });
});

describe('natural expiry (tick)', () => {
  it('focus -> break -> focus(2) -> finished, with no break after the last sprint', () => {
    let t = started(0);
    t = T.tick(t, plan, 25 * MIN).timer;
    expect(t).toMatchObject({ phase: 'break', sprintIndex: 1 });
    t = T.tick(t, plan, 30 * MIN).timer;
    expect(t).toMatchObject({ phase: 'focus', sprintIndex: 2 });
    const r = T.tick(t, plan, 55 * MIN);
    expect(r.timer.phase).toBe('finished');
    expect(r.events.at(-1).type).toBe('finished');
  });

  it('chains blocks from the previous end time so a late tick loses nothing', () => {
    // Tab was throttled: first tick arrives 2 minutes into the break.
    const t = T.tick(started(0), plan, 27 * MIN).timer;
    expect(t.phase).toBe('break');
    expect(T.remaining(t, 27 * MIN)).toBe(3 * MIN);
  });

  it('catches up across several blocks after a long sleep', () => {
    const r = T.tick(started(0), plan, 40 * MIN);
    expect(r.timer).toMatchObject({ phase: 'focus', sprintIndex: 2 });
    expect(T.remaining(r.timer, 40 * MIN)).toBe(15 * MIN);
    expect(r.events.filter((e) => e.type === 'blockEnd').every((e) => e.early === false)).toBe(true);
  });

  it('does nothing before the end time', () => {
    const t = started(0);
    expect(T.tick(t, plan, 24 * MIN).timer).toBe(t);
  });
});

describe('switching (B / F / S)', () => {
  it('B ends the sprint early and starts its break', () => {
    const r = T.switchToBreak(started(0), plan, 10 * MIN);
    expect(r.timer).toMatchObject({ phase: 'break', sprintIndex: 1, durationMs: 5 * MIN });
    expect(r.events[0]).toMatchObject({ type: 'blockEnd', phase: 'focus', early: true, start: 0, end: 10 * MIN });
  });

  it('B only works during focus', () => {
    const brk = T.switchToBreak(started(0), plan, MIN).timer;
    expect(T.switchToBreak(brk, plan, 2 * MIN).timer).toBe(brk);
  });

  it('F during a break starts the next sprint now', () => {
    const brk = T.switchToBreak(started(0), plan, MIN).timer;
    const t = T.switchToFocus(brk, plan, 2 * MIN).timer;
    expect(t).toMatchObject({ phase: 'focus', sprintIndex: 2 });
    expect(T.remaining(t, 2 * MIN)).toBe(25 * MIN);
  });

  it('F only works during a break', () => {
    const t = started(0);
    expect(T.switchToFocus(t, plan, MIN).timer).toBe(t);
  });

  it('S does the same as F and logs a skip', () => {
    const brk = T.switchToBreak(started(0), plan, MIN).timer;
    const r = T.skipBreak(brk, plan, 2 * MIN);
    expect(r.timer).toMatchObject({ phase: 'focus', sprintIndex: 2 });
    expect(r.events[0].type).toBe('skipBreak');
  });

  it('switching clears a paused state', () => {
    const paused = T.pause(started(0), MIN).timer;
    expect(T.switchToBreak(paused, plan, 2 * MIN).timer.paused).toBe(false);
  });

  it('a break taken early after the last sprint finishes the session when it ends', () => {
    let t = T.tick(started(0), plan, 30 * MIN).timer; // sprint 2
    t = T.switchToBreak(t, plan, 31 * MIN).timer;
    expect(t).toMatchObject({ phase: 'break', sprintIndex: 2 });
    expect(T.switchToFocus(t, plan, 32 * MIN).timer.phase).toBe('finished');
  });
});

describe('end', () => {
  it('finishes the session and marks the block as ended early', () => {
    const r = T.end(started(0), 10 * MIN);
    expect(r.timer.phase).toBe('finished');
    expect(r.events[0]).toMatchObject({ type: 'blockEnd', early: true });
  });
});
