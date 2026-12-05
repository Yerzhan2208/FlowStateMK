// @vitest-environment jsdom
/**
 * Phase 4: gestures reach the same commands as keys, with visible feedback
 * (hold ring, volume overlay, chips), and the tutorial ticks them off.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, startFromForm, $, $$, text } from './helpers.js';
import { sequence } from '../src/input/hand/handShape.js';

vi.mock('../src/ui/cameraView.js', () => ({ mountCameraView: async () => () => {} }));

let ctx;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  ctx = mount();
});
afterEach(() => {
  ctx.app.destroy();
  vi.useRealTimers();
});

const feed = (frames) => frames.forEach((f) => ctx.app.gestures.onFrame(f, f.t));
const state = () => ctx.app.store.getState();

describe('gestures in a session', () => {
  beforeEach(() => startFromForm({ task: 'Gestures' }));

  it('the hold ring fills while the palm is held, then the session pauses', () => {
    feed(sequence({ t1: 500 }));
    expect($('.hold').classList.contains('is-active')).toBe(true);
    feed(sequence({ t0: 533, t1: 1100 }));
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    expect(state().log.find((e) => e.type === 'command')).toMatchObject({ name: 'togglePause', source: 'gesture' });
  });

  it('a swipe switches to break with the same screen change as B', () => {
    feed(sequence({ t1: 250, from: { x: 150, y: 250 }, to: { x: 500, y: 250 } }));
    expect(text('.pill')).toBe('Break · After sprint 1 of 4');
    expect(document.documentElement.dataset.phase).toBe('break');
  });

  it('wrist height opens the volume overlay; a fist locks it and it fades', () => {
    feed(sequence({ t1: 1200, from: { x: 560, y: 300 }, to: { x: 560, y: 220 } }));
    expect($('.vol-overlay').hidden).toBe(false);
    expect(text('.vol__pct')).toBe(`${state().sound.volume}%`);
    const raised = state().sound.volume;
    expect(raised).toBeGreaterThan(70); // started at 62, wrist rose
    expect(text('.chip--button')).toBe('Tracking wrist');
    feed(sequence({ t0: 1233, t1: 1700, from: { x: 560, y: 220 }, pose: 'fist' }));
    expect($('.vol-overlay').classList.contains('is-fading')).toBe(true);
    vi.advanceTimersByTime(700);
    expect($('.vol-overlay').hidden).toBe(true);
    expect(state().sound.volume).toBe(raised); // locked
  });
});

describe('Gesture Tutorial (fig 4.5)', () => {
  it('opens from Help › Replay tutorial and ticks each gesture once recognised', () => {
    ctx.app.bus.dispatch('replayTutorial', {}, { source: 'menu' });
    expect(document.documentElement.dataset.screen).toBe('tutorial');
    expect($('.menubar').hidden).toBe(true);
    expect(text('.tut__off-title')).toBe('The camera is off');
    expect($$('.tut__step.is-current')[0].textContent).toMatch(/Swipe left or right/);

    ctx.app.signals.emit({ type: 'swipe' });
    expect($$('.tut__step')[0].classList.contains('is-done')).toBe(true);
    expect($$('.tut__step.is-current')[0].textContent).toMatch(/Open palm/);

    ctx.app.signals.emit({ type: 'palm' });
    ctx.app.signals.emit({ type: 'volumeLocked' });
    expect($$('.tut__step.is-done').length).toBe(3);
    expect(text('.tut__nav .btn-primary')).toBe('Continue');

    $('.tut__nav .btn-primary').click();
    expect(document.documentElement.dataset.screen).toBe('start');
    expect(state().setupDone).toBe(true);
  });

  it('lets the user choose the tracking hand (report 5.2)', () => {
    ctx.app.bus.dispatch('replayTutorial', {}, { source: 'menu' });
    const radios = $$('.tut__hand input[type=radio]');
    expect(radios.map((r) => r.value)).toEqual(['either', 'right', 'left']);
    expect(radios[0].checked).toBe(true);
    radios[1].click();
    expect(state().view.hand).toBe('right');
    expect($$('.tut__hand input')[1].checked).toBe(true);
  });
});
