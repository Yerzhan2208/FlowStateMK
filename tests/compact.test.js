// @vitest-environment jsdom
/**
 * Phase 7: compact mode. jsdom has no Document Picture-in-Picture, so this
 * exercises the in-window fallback (the PiP path is checked in Chrome).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { returningStorage, memoryStorage, mountDom, press, startFromForm, $, text } from './helpers.js';

let app;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  mountDom();
  app = createApp(document, { storage: returningStorage(), devices: false });
});
afterEach(() => {
  app.destroy();
  vi.useRealTimers();
});

describe('compact mode (fig 4.13)', () => {
  it('is unavailable before a session starts', () => {
    expect(app.bus.isEnabled('toggleCompact')).toBe(false);
  });

  it('C shrinks to the card in the top-right corner; Space still pauses; C again expands', () => {
    startFromForm({ task: 'Compact' });
    document.activeElement?.blur();
    press('c', {}, window);
    expect(document.documentElement.dataset.compact).toBe('window');
    expect(text('.compact__time')).toBe('25:00');
    expect(text('.compact__label')).toBe('Focus · sprint 1 of 4');
    expect($('.compact__pause').getAttribute('aria-label')).toBe('Pause (Space)');

    press(' ', { code: 'Space' }, window);
    expect(text('.compact__label')).toBe('Paused · sprint 1 of 4');

    press('c', {}, window);
    expect(document.documentElement.dataset.compact).toBe('off');
    expect($('.compact')).toBe(null);
  });

  it('shows "Parked · …" under the card when a thought is parked, for 4 s', () => {
    startFromForm({ task: 'Compact' });
    app.bus.dispatch('toggleCompact', {}, { source: 'key' });
    app.bus.dispatch('parkThought', { text: 'Check assignment deadline', via: 'voice' }, { source: 'voice' });
    expect($('.compact__parked').hidden).toBe(false);
    expect(text('.compact__parked')).toBe('Parked · Check assignment deadline');
    vi.advanceTimersByTime(4100);
    expect($('.compact__parked').hidden).toBe(true);
  });

  it('ending the session closes compact mode', () => {
    startFromForm({ task: 'Compact' });
    app.bus.dispatch('toggleCompact', {}, { source: 'key' });
    app.bus.dispatch('endSession', { confirmed: true }, { source: 'menu' });
    expect(document.documentElement.dataset.compact).toBe('off');
    expect(document.documentElement.dataset.screen).toBe('summary');
  });
});
