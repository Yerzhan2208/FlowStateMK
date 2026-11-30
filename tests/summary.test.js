import { describe, it, expect } from 'vitest';
import * as T from '../src/core/timer.js';
import { focusedMs, timeline, sprintCount, narrative, formatDuration } from '../src/core/summary.js';
import { recentLabel, sessionLine, formatMinutes } from '../src/core/display.js';
import { plannedMinutes } from '../src/core/session.js';

const MIN = 60_000;
const plan = T.makePlan({ sprintMin: 25, sprints: 4, breakMin: 5 });
const cmd = (name, source, extra = {}) => ({ type: 'command', name, source, sprint: 2, paused: false, ...extra });

describe('summary from the session log', () => {
  it('fig 4.14 example: 3 full sprints + 1 ended early, extended once by voice, paused 3 times by palm', () => {
    const log = [];
    let t = T.start(plan, 0);
    log.push(...t.events);
    let timer = t.timer;
    const step = (r) => {
      log.push(...r.events);
      timer = r.timer;
    };
    step(T.tick(timer, plan, 30 * MIN)); // sprint 1 + break 1 done, now sprint 2
    step(T.addMinutes(timer, 5, 31 * MIN));
    log.push(cmd('addFiveMinutes', 'voice'));
    for (const at of [35, 40, 45]) {
      step(T.pause(timer, at * MIN));
      log.push(cmd('togglePause', 'gesture', { paused: true }));
      step(T.resume(timer, (at + 1) * MIN));
      log.push(cmd('togglePause', 'gesture', { paused: false }));
    }
    // sprint 2 now ends at 30+30+3 = 63 min
    step(T.tick(timer, plan, 63 * MIN)); // break 2
    step(T.tick(timer, plan, 68 * MIN)); // sprint 3
    step(T.tick(timer, plan, 93 * MIN)); // break 3
    step(T.tick(timer, plan, 98 * MIN)); // sprint 4
    step(T.end(timer, 118 * MIN)); // ended early after 20 min

    expect(sprintCount(log)).toBe(4);
    expect(formatDuration(focusedMs(log))).toBe('1h 40m'); // 25 + 30 + 25 + 20
    expect(timeline(log).map((b) => b.kind)).toEqual(['focus', 'break', 'focus', 'break', 'focus', 'break', 'early']);
    expect(narrative(log)).toBe('Sprint 2 was extended by 5 minutes by voice. Paused 3 times by palm gesture. Ended early during sprint 4.');
  });

  it('paused time does not count as focus, even if still paused at the end', () => {
    let r = T.start(plan, 0);
    const log = [...r.events];
    r = T.pause(r.timer, 10 * MIN);
    log.push(...r.events);
    r = T.end(r.timer, 20 * MIN);
    log.push(...r.events);
    expect(focusedMs(log)).toBe(10 * MIN);
  });

  it('mixes sources in one sentence', () => {
    const log = [cmd('togglePause', 'key', { paused: true }), cmd('togglePause', 'gesture', { paused: true }), cmd('togglePause', 'key', { paused: true })];
    expect(narrative(log)).toBe('Paused 3 times: 2 from the keyboard, 1 by palm gesture.');
  });

  it('says so when nothing changed', () => {
    expect(narrative([])).toBe('No pauses or changes. The plan ran as set.');
  });
});

describe('Start Session copy', () => {
  it('plans 4 × 25 + 3 breaks = 1 h 55 min (fig 4.6)', () => {
    expect(plannedMinutes({ sprintMin: 25, sprints: 4, breakMin: 5 })).toBe(115);
    expect(formatMinutes(115)).toBe('1 h 55 min');
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
  });

  it('labels recent sessions like the reference', () => {
    const now = new Date(2026, 10, 30, 10).getTime(); // Monday 30 Nov 2026
    expect(recentLabel(new Date(2026, 10, 30, 8).getTime(), now)).toBe('today');
    expect(recentLabel(new Date(2026, 10, 29, 23).getTime(), now)).toBe('yesterday');
    expect(recentLabel(new Date(2026, 10, 26, 9).getTime(), now)).toBe('Thursday');
    expect(recentLabel(new Date(2026, 10, 20, 9).getTime(), now)).toBe('last week');
    expect(sessionLine({ sprints: 3, sprintMin: 50, sound: 'rain', startedAt: new Date(2026, 10, 29).getTime() }, now))
      .toBe('3 × 50 min · Rainfall · yesterday');
    expect(sessionLine({ sprints: 4, sprintMin: 25, sound: 'none', startedAt: now }, now)).toBe('4 × 25 min · No sound · today');
  });
});
