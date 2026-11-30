// @vitest-environment jsdom
/**
 * Phase 8: first visit runs the 3-step setup (fig 4.1, 4.4); permissions are
 * asked separately; denied devices leave the app usable; plus the reversal
 * and feedback fixes from the Golden Rules review.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, press, $, $$, text } from './helpers.js';
import { feedbackText } from '../src/app.js';
import { timeline, sprintCount, narrative } from '../src/core/summary.js';
import * as T from '../src/core/timer.js';

let ctx;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => {
  ctx?.app.destroy();
  ctx = null;
  vi.useRealTimers();
});

describe('first visit: Welcome & Permissions (fig 4.4)', () => {
  it('opens on step 1 of 3 with separate camera and mic requests and their reasons', () => {
    ctx = mount({ firstVisit: true, effects: { toggleCamera() {}, toggleMic() {} } });
    expect(document.documentElement.dataset.screen).toBe('welcome');
    expect($('.menubar').hidden).toBe(true);
    expect(text('.welcome__step')).toBe('Setup · step 1 of 3 · Permissions');
    expect($$('.perm__title').map((e) => e.textContent)).toEqual(['Camera', 'Microphone']);
    expect(text('.perm__reason')).toBe('Reads hand gestures. Video stays on this device.');
    expect($$('.perm__allow').map((b) => b.textContent)).toEqual(['Allow', 'Allow']);
  });

  it('Allow asks for that device only; its row shows Allowed / Blocked', () => {
    const asked = [];
    ctx = mount({ firstVisit: true, effects: { toggleCamera: () => asked.push('camera'), toggleMic: () => asked.push('mic') } });
    $$('.perm__allow')[1].click();
    expect(asked).toEqual(['mic']);
    ctx.app.store.setState((s) => ({ devices: { ...s.devices, camera: 'on', mic: 'denied' } }));
    expect(text('.perm__ok')).toBe('Allowed');
    expect($$('.perm__note')[1].textContent).toMatch(/^Blocked\./);
    expect($$('.perm__allow')[0].textContent).toBe('Try again');
  });

  it('"Learn the 3 gestures" opens the tutorial (step 2); Back returns; Skip tutorial reaches Start Session', () => {
    ctx = mount({ firstVisit: true });
    $('.welcome__learn').click();
    expect(document.documentElement.dataset.screen).toBe('tutorial');
    expect(text('.tutorial-screen .eyebrow')).toBe('Setup · step 2 of 3 · Gestures');
    $('.tut__back').click();
    expect(document.documentElement.dataset.screen).toBe('welcome');
    $('.welcome__learn').click();
    $('.tut__nav .btn-outline').click();
    expect(document.documentElement.dataset.screen).toBe('start');
  });

  it('"Skip, I’ll use keyboard and touch" goes straight to Start Session, and is remembered', () => {
    ctx = mount({ firstVisit: true });
    const { storage } = ctx;
    $('.welcome__skip').click();
    expect(document.documentElement.dataset.screen).toBe('start');
    ctx.app.destroy();
    ctx = mount({ storage });
    expect(document.documentElement.dataset.screen).toBe('start');
  });
});

describe('Golden Rule 6: an accidental break is easy to reverse', () => {
  const plan = T.makePlan();

  it('F within 10 s restores the interrupted sprint; later it starts the next one; S never restores', () => {
    const focus = T.start(plan, 0).timer;
    const brk = T.switchToBreak(focus, plan, 60_000).timer;
    const back = T.switchToFocus(brk, plan, 65_000).timer;
    expect(back).toMatchObject({ phase: 'focus', sprintIndex: 1, restored: true });
    expect(T.remaining(back, 65_000)).toBe(24 * 60_000);
    expect(T.switchToFocus(brk, plan, 75_000).timer.sprintIndex).toBe(2);
    expect(T.skipBreak(brk, plan, 61_000).timer.sprintIndex).toBe(2);
  });

  it('the Summary shows a restored sprint as focus and counts it once', () => {
    let r = T.start(plan, 0);
    const log = [...r.events];
    for (const step of [
      (t) => T.switchToBreak(t, plan, 60_000),
      (t) => T.switchToFocus(t, plan, 63_000),
      (t) => T.end(t, 120_000),
    ]) {
      r = step(r.timer);
      log.push(...r.events);
    }
    log.push({ type: 'command', name: 'switchToBreak', source: 'gesture', sprint: 1 });
    expect(timeline(log).map((b) => b.kind)).toEqual(['focus', 'early']);
    expect(sprintCount(log)).toBe(1);
    expect(narrative(log)).not.toMatch(/break/);
  });
});

describe('Golden Rule 3: feedback when the result is not on screen', () => {
  const base = {
    screen: 'start',
    view: { compact: false, presence: 60, hints: true, glow: true },
    sound: { id: 'rain', volume: 67, muted: false },
    timer: { phase: 'idle' },
    session: null,
  };

  it('volume and sound keys on Start Session get a toast; on the Focus screen the panel shows it', () => {
    expect(feedbackText({ name: 'volumeUp', args: {} }, base)).toBe('Volume 67%');
    expect(feedbackText({ name: 'selectSound', args: {} }, base)).toBe('Sound: Rainfall');
    expect(feedbackText({ name: 'volumeUp', args: {} }, { ...base, screen: 'focus', timer: { phase: 'focus' } })).toBe(null);
  });

  it('Presence always confirms what was chosen', () => {
    expect(feedbackText({ name: 'setPresence', args: {} }, { ...base, view: { ...base.view, presence: 120 } }))
      .toBe('Presence: pause after 2 min away');
  });

  it('in the app: ↑ on Start Session shows the new volume', () => {
    ctx = mount();
    document.activeElement?.blur();
    press('ArrowUp', {}, window);
    expect(text('.toast')).toBe('Volume 67%');
  });
});
