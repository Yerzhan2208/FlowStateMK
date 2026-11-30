// @vitest-environment jsdom
/**
 * Phase 1 "done when": a 25-minute sprint can be run, paused, extended and
 * switched to break entirely from the keyboard.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, press, startFromForm, $, text } from './helpers.js';

const MIN = 60_000;
let ctx;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  ctx = mount();
  startFromForm({ task: 'Calculus revision' });
  document.activeElement?.blur();
});
afterEach(() => {
  ctx.app.destroy();
  vi.useRealTimers();
});

describe('keyboard-only sprint', () => {
  it('starts running at 25:00 on sprint 1 of 4', () => {
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
    expect(text('.ring__time')).toBe('25:00');
    expect(text('.ring__subtitle')).toBe('left of 25:00 · Calculus revision');
    expect(text('.cmd__caption--strong')).toBe('Pause · Space');
  });

  it('the clock runs, Space pauses and resumes', () => {
    vi.advanceTimersByTime(6 * MIN + 18_000);
    expect(text('.ring__time')).toBe('18:42');
    press(' ', { code: 'Space' });
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    expect(text('.cmd__caption--strong')).toBe('Resume · Space');
    vi.advanceTimersByTime(5 * MIN);
    expect(text('.ring__time')).toBe('18:42');
    press(' ', { code: 'Space' });
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
  });

  it('+ adds five minutes', () => {
    press('+');
    expect(text('.ring__time')).toBe('30:00');
    expect(text('.ring__subtitle')).toBe('left of 30:00 · Calculus revision');
  });

  it('B switches to break (label, button text and theme change), F returns to focus', () => {
    press('b');
    expect(text('.pill')).toBe('Break · After sprint 1 of 4');
    expect(document.documentElement.dataset.phase).toBe('break');
    expect(text('.ring__time')).toBe('05:00');
    expect($('.cmd--secondary:last-child button').textContent).toBe('Focus now');
    expect($('.hintbar').hidden).toBe(true);
    expect($('.break-note').hidden).toBe(false);
    expect(text('.sound__name')).toBe('Rainfall');

    vi.advanceTimersByTime(20_000);
    press('f');
    expect(text('.pill')).toBe('Focus · Sprint 2 of 4');
    expect(document.documentElement.dataset.phase).toBe('focus');
  });

  it('F right after an accidental B restores the same sprint with its time (easy reversal)', () => {
    vi.advanceTimersByTime(6 * MIN + 18_000);
    press('b');
    vi.advanceTimersByTime(3000);
    press('f');
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
    expect(text('.ring__time')).toBe('18:42');
    expect(text('.toast')).toBe('Back to sprint 1 · 18:42 left');
  });

  it('S skips a break but does nothing during focus', () => {
    press('s');
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
    press('b');
    press('s');
    expect(text('.pill')).toBe('Focus · Sprint 2 of 4');
  });

  it('a sprint that runs out moves to its break on its own', () => {
    vi.advanceTimersByTime(25 * MIN + 500);
    expect(text('.pill')).toBe('Break · After sprint 1 of 4');
  });

  it('Space on a focused button pauses instead of clicking the button', () => {
    const addBtn = $('.cmd--secondary button');
    addBtn.focus();
    const down = press(' ', { code: 'Space' }, addBtn);
    expect(down.defaultPrevented).toBe(true);
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    expect(text('.ring__time')).toBe('25:00');
  });

  it('every route gives the same state: button click == key press', () => {
    $('.btn-pause').click();
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    $('.cmd--secondary button').click();
    expect(text('.ring__time')).toBe('30:00');
  });

  it('volume, sound and view keys work', () => {
    press('ArrowUp');
    expect(text('.sound .panel__value')).toBe('67%');
    press('ArrowDown');
    press('ArrowDown');
    expect(text('.sound .panel__value')).toBe('57%');
    press('m');
    expect(text('.sound .panel__value')).toBe('Muted');
    press('3');
    expect(text('.sound__name')).toBe('Pink noise');
    press('h');
    expect($('.hintbar').hidden).toBe(true);
    press('g');
    expect(document.documentElement.dataset.glow).toBe('off');
  });
});
