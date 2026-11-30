import { describe, it, expect } from 'vitest';
import * as T from '../src/core/timer.js';
import { formatClock, phaseLabel, ringSubtitle, ringFraction, activeSoundId, thoughtMeta } from '../src/core/display.js';

const MIN = 60_000;
const plan = T.makePlan({ sprintMin: 25, sprints: 4 });

describe('formatClock', () => {
  it('formats mm:ss and rounds up partial seconds', () => {
    expect(formatClock(18 * MIN + 42_000)).toBe('18:42');
    expect(formatClock(500)).toBe('00:01');
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(-5)).toBe('00:00');
    expect(formatClock(65 * MIN)).toBe('65:00');
  });
});

describe('copy matches the reference screens', () => {
  // Sprint 2 of 4, as in fig 4.7 / 4.11 / 4.12
  let focus = T.start(plan, 0).timer;
  focus = T.tick(focus, plan, 30 * MIN).timer; // sprint 2

  it('focus (fig 4.7)', () => {
    expect(phaseLabel(focus, plan)).toBe('Focus · Sprint 2 of 4');
    expect(ringSubtitle(focus, 'Calculus revision')).toBe('left of 25:00 · Calculus revision');
  });

  it('break (fig 4.11)', () => {
    const brk = T.switchToBreak(focus, plan, 40 * MIN).timer;
    expect(phaseLabel(brk, plan)).toBe('Break · After sprint 2 of 4');
    expect(ringSubtitle(brk, 'Calculus revision')).toBe('left of 05:00 · stand up and stretch');
  });

  it('paused (fig 4.12)', () => {
    const paused = T.pause(focus, 40 * MIN).timer;
    expect(phaseLabel(paused, plan)).toBe('Paused · Sprint 2 of 4');
    expect(ringSubtitle(paused, 'Calculus revision')).toBe('paused · Calculus revision');
  });

  it('extended sprint shows the new total', () => {
    const ext = T.addMinutes(focus, 5, 40 * MIN).timer;
    expect(ringSubtitle(ext, 'X')).toBe('left of 30:00 · X');
  });
});

describe('ringFraction', () => {
  it('is 1 at the start and shrinks to 0', () => {
    const t = T.start(plan, 0).timer;
    expect(ringFraction(t, 0)).toBe(1);
    expect(ringFraction(t, 12.5 * MIN)).toBeCloseTo(0.5);
    expect(ringFraction(t, 99 * MIN)).toBe(0);
  });
});

describe('activeSoundId', () => {
  it('switches to rainfall during breaks only', () => {
    const sound = { id: 'brown' };
    expect(activeSoundId({ timer: { phase: 'focus' }, sound })).toBe('brown');
    expect(activeSoundId({ timer: { phase: 'break' }, sound })).toBe('rain');
  });
});

describe('thoughtMeta', () => {
  it('shows age and source for this sprint, sprint number for earlier ones', () => {
    expect(thoughtMeta({ createdAt: 0, source: 'voice', sprintIndex: 2 }, 2 * MIN, 2)).toBe('2 min ago · voice');
    expect(thoughtMeta({ createdAt: 0, source: 'voice', sprintIndex: 2 }, 10_000, 2)).toBe('just now · voice');
    expect(thoughtMeta({ createdAt: 0, sprintIndex: 1 }, 2 * MIN, 2)).toBe('Sprint 1');
  });
});
