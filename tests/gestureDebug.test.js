// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, press, startFromForm, $, text } from './helpers.js';
import { sequence } from '../src/input/hand/handShape.js';

vi.mock('../src/ui/cameraView.js', () => ({ mountCameraView: async () => () => {} }));

let ctx;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  ctx = mount();
  startFromForm({ task: 'Debug' });
  document.activeElement?.blur();
});
afterEach(() => {
  ctx.app.destroy();
  vi.useRealTimers();
});

describe('gesture debug panel', () => {
  it('` toggles it; it explains the camera is off', () => {
    expect($('.gdebug').hidden).toBe(true);
    press('`', { code: 'Backquote' }, window);
    expect($('.gdebug').hidden).toBe(false);
    expect(text('.gdebug__off')).toBe('Camera off');
    press('`', { code: 'Backquote' }, window);
    expect($('.gdebug').hidden).toBe(true);
  });

  it('shows what the classifiers see, and why a hand is rejected', () => {
    press('`', { code: 'Backquote' }, window);
    sequence({ t1: 500 }).forEach((f) => ctx.app.gestures.onFrame(f, f.t));
    vi.advanceTimersByTime(150);
    expect(text('.gdebug__lines')).toMatch(/hand used/);
    expect(text('.gdebug__lines')).toMatch(/open palm yes/);
    expect(text('.gdebug__lines')).toMatch(/palm hold 4\d%|palm hold 5\d%/);

    sequence({ t0: 600, t1: 700, size: 20 }).forEach((f) => ctx.app.gestures.onFrame(f, f.t));
    vi.advanceTimersByTime(150);
    expect(text('.gdebug__lines')).toMatch(/REJECTED: too small/);
  });

  it('lists recognised gestures', () => {
    press('`', { code: 'Backquote' }, window);
    sequence({ t1: 1100 }).forEach((f) => ctx.app.gestures.onFrame(f, f.t));
    expect(text('.gdebug__events')).toMatch(/OPEN PALM → pause\/resume/);
  });
});
