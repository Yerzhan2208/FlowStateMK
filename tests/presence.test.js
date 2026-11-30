// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createAbsenceTracker, awayMessage, describeWait, awayLimitMs } from '../src/input/presence/presence.js';
import { mount, press, startFromForm, $, $$, text } from './helpers.js';

describe('absence tracker (pure)', () => {
  it('counts how long the face has been missing and reports its return', () => {
    const t = createAbsenceTracker();
    expect(t.update(true, 0)).toEqual({ present: true, absentMs: 0, returned: false });
    expect(t.update(false, 1000).absentMs).toBe(0);
    expect(t.update(false, 61_000).absentMs).toBe(60_000);
    expect(t.update(true, 62_000).returned).toBe(true);
    expect(t.update(true, 63_000).returned).toBe(false);
  });

  it('wording matches fig 4.12', () => {
    expect(awayMessage({ limitMs: 60_000, sprint: 2, phase: 'focus', left: '12:04' }))
      .toBe('No face was seen by the camera for 60 seconds, so Sprint 2 paused at 12:04 left. Nothing else changed.');
    expect(describeWait(120_000)).toBe('2 minutes');
  });

  it('View › Presence and the session option decide the limit', () => {
    const s = (presence, opt = true) => ({ view: { presence }, session: { options: { presence: opt } } });
    expect(awayLimitMs(s(60))).toBe(60_000);
    expect(awayLimitMs(s(120))).toBe(120_000);
    expect(awayLimitMs(s('off'))).toBe(null);
    expect(awayLimitMs(s(60, false))).toBe(null);
  });
});

describe('stepped away (fig 4.12)', () => {
  let ctx;
  const MIN = 60_000;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    ctx = mount();
    startFromForm({ task: 'Calculus revision' });
  });
  afterEach(() => {
    ctx.app.destroy();
    vi.useRealTimers();
  });
  const check = (present, at) => {
    vi.setSystemTime(at);
    vi.advanceTimersByTime(0);
    ctx.app.presence.onCheck(present, at);
  };

  it('no face for 60 s pauses; the face coming back shows Welcome back; Space resumes', () => {
    vi.advanceTimersByTime(12 * MIN + 56_000); // 12:04 left
    const t0 = Date.now();
    check(false, t0);
    check(false, t0 + 59_000);
    expect(ctx.app.store.getState().timer.paused).toBe(false);
    check(false, t0 + 60_000);
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    expect($$('.chip')[2].textContent).toBe('No face');
    expect($('.dialog')).toBe(null); // nobody there to read it yet

    check(true, t0 + 90_000);
    expect(text('.dialog__title')).toBe('Welcome back');
    expect(text('.dialog__text')).toBe('No face was seen by the camera for 60 seconds, so Sprint 1 paused at 11:04 left. Nothing else changed.');
    expect($$('.chip')[2].textContent).toBe('Present');

    press(' ', { code: 'Space' }, window);
    expect($('.dialog')).toBe(null);
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
  });

  it('Keep paused closes the box and stays paused', () => {
    const t0 = Date.now();
    check(false, t0);
    check(false, t0 + 60_000);
    check(true, t0 + 61_000);
    $$('.dialog__actions button').find((b) => b.textContent === 'Keep paused').click();
    expect(ctx.app.store.getState().timer.paused).toBe(true);
    expect($('.dialog')).toBe(null);
  });

  it('View › Presence: 2 min waits longer, Off never pauses', () => {
    ctx.app.bus.dispatch('setPresence', { value: 120 }, { source: 'menu' });
    const t0 = Date.now();
    check(false, t0);
    check(false, t0 + 60_000);
    expect(ctx.app.store.getState().timer.paused).toBe(false);
    check(false, t0 + 120_000);
    expect(ctx.app.store.getState().timer.paused).toBe(true);

    ctx.app.bus.dispatch('togglePause', {}, { source: 'key' });
    ctx.app.bus.dispatch('setPresence', { value: 'off' }, { source: 'menu' });
    check(true, t0 + 121_000);
    check(false, t0 + 122_000);
    check(false, t0 + 600_000);
    expect(ctx.app.store.getState().timer.paused).toBe(false);
  });

  it('the Summary says the pause was automatic', () => {
    const t0 = Date.now();
    check(false, t0);
    check(false, t0 + 60_000);
    check(true, t0 + 61_000);
    press('Escape');
    press('e', { ctrlKey: true });
    $$('.dialog__actions button').find((b) => b.textContent === 'End session').click();
    expect(text('.summary__note')).toMatch(/Paused once automatically when you stepped away\./);
  });
});
