// @vitest-environment jsdom
/**
 * Phase 1 "done when": a 25-minute sprint can be run, paused, extended and
 * switched to break entirely from the keyboard.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp } from '../src/app.js';

const MIN = 60_000;

function press(key, code = '', target = window) {
  const down = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true });
  target.dispatchEvent(down);
  target.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
  return down;
}

const $ = (sel) => document.querySelector(sel);
const text = (sel) => $(sel).textContent;

let app;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  document.body.innerHTML = '<div id="app"><header id="menu-root"></header><main id="screen-root"></main></div>';
  app = createApp(document);
});
afterEach(() => {
  app.destroy();
  vi.useRealTimers();
});

describe('keyboard-only sprint', () => {
  it('opens paused at 25:00 on sprint 1 of 4', () => {
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    expect(text('.ring__time')).toBe('25:00');
    expect(text('.cmd__caption--strong')).toBe('Resume · Space');
  });

  it('Space starts, the clock runs, Space pauses', () => {
    press(' ', 'Space');
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
    vi.advanceTimersByTime(6 * MIN + 18_000);
    expect(text('.ring__time')).toBe('18:42');
    expect(text('.ring__subtitle')).toBe('left of 25:00 · Focus session');

    press(' ', 'Space');
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    vi.advanceTimersByTime(5 * MIN);
    expect(text('.ring__time')).toBe('18:42');
  });

  it('+ adds five minutes', () => {
    press(' ', 'Space');
    press('+');
    expect(text('.ring__time')).toBe('30:00');
    expect(text('.ring__subtitle')).toBe('left of 30:00 · Focus session');
  });

  it('B switches to break (label, icon text and theme change), F returns to focus', () => {
    press(' ', 'Space');
    press('b');
    expect(text('.pill')).toBe('Break · After sprint 1 of 4');
    expect(document.documentElement.dataset.phase).toBe('break');
    expect(text('.ring__time')).toBe('05:00');
    expect($('.cmd--secondary:last-child button').textContent).toBe('Focus now');
    expect($('.hintbar').hidden).toBe(true);
    expect($('.break-note').hidden).toBe(false);
    expect(text('.sound__name')).toBe('Rainfall');

    press('f');
    expect(text('.pill')).toBe('Focus · Sprint 2 of 4');
    expect(document.documentElement.dataset.phase).toBe('focus');
  });

  it('S skips a break but does nothing during focus', () => {
    press(' ', 'Space');
    press('s');
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
    press('b');
    press('s');
    expect(text('.pill')).toBe('Focus · Sprint 2 of 4');
  });

  it('a sprint that runs out moves to its break on its own', () => {
    press(' ', 'Space');
    vi.advanceTimersByTime(25 * MIN + 500);
    expect(text('.pill')).toBe('Break · After sprint 1 of 4');
  });

  it('Space on a focused button pauses instead of clicking the button', () => {
    press(' ', 'Space');
    const addBtn = $('.cmd--secondary button');
    addBtn.focus();
    const down = press(' ', 'Space', addBtn);
    expect(down.defaultPrevented).toBe(true);
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    expect(text('.ring__time')).toBe('25:00');
  });

  it('every route gives the same state: button click == key press', () => {
    $('.btn-pause').click();
    expect(text('.pill')).toBe('Focus · Sprint 1 of 4');
    $('.cmd--secondary button').click();
    expect(text('.ring__time')).toBe('30:00');
  });
});
