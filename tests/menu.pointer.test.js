// @vitest-environment jsdom
/**
 * Regression: hovering a menu item used to rebuild the dropdown, replacing
 * the element under the pointer between mouse down and up, so real mouse
 * clicks on menu items (e.g. Help › Replay tutorial) did nothing.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { returningStorage, mountDom, startFromForm, $$ } from './helpers.js';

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

const openMenu = (title) => {
  const btn = $$('.menubar__title').find((b) => b.textContent === title);
  btn.dispatchEvent(new Event('pointerdown', { bubbles: true }));
};
const item = (label) => $$('.menu__item').find((el) => el.textContent.includes(label));

describe('menu items under the mouse', () => {
  it('hovering highlights the item without replacing it', () => {
    startFromForm({ task: 'Menu' });
    openMenu('Help');
    const before = item('Replay tutorial');
    before.dispatchEvent(new Event('pointerenter'));
    const after = item('Replay tutorial');
    expect(after).toBe(before);
    expect(after.classList.contains('is-active')).toBe(true);
    after.click();
    expect(document.documentElement.dataset.screen).toBe('tutorial');
  });

  it('the clock ticking does not replace the items either', () => {
    startFromForm({ task: 'Menu' });
    openMenu('Session');
    const before = item('Switch to break');
    vi.advanceTimersByTime(3000);
    expect(item('Switch to break')).toBe(before);
  });
});
