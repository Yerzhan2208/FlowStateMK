// @vitest-environment jsdom
/**
 * Phase 2 "done when": every command in the CLAUDE.md table works from the
 * menu and its key. Plus Start Session, Summary and persistence.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { returningStorage, mount, memoryStorage, press, startFromForm, $, $$, text } from './helpers.js';
import { KEYS } from '../src/core/persistence.js';

const MIN = 60_000;
let ctx;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 30, 10, 0, 0));
});
afterEach(() => {
  ctx?.app.destroy();
  vi.useRealTimers();
});

const openMenu = (title) => {
  const btn = $$('.menubar__title').find((b) => b.textContent === title);
  btn.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
};
const menuItems = () => $$('.menu:not(.menu--sub) .menu__item');
const item = (label, sub = false) =>
  $$(`${sub ? '.menu--sub' : '.menu:not(.menu--sub)'} .menu__item`).find((el) => el.querySelector('.menu__label').textContent === label);
const state = () => ctx.app.store.getState();

describe('Start Session', () => {
  beforeEach(() => {
    ctx = mount();
  });

  it('a returning user with no history opens on Start Session with an empty recent list and no status chips', () => {
    expect(document.documentElement.dataset.screen).toBe('start');
    expect(text('.recent__empty')).toMatch(/recent sessions will appear here/);
    expect($('.menubar__chips').hidden).toBe(true);
  });

  it('shows the planned end time and total like fig 4.6', () => {
    expect(text('.start__ends')).toMatch(/^Ends about .+ · total 1 h 55 min$/);
    $$('.spin__btn')[1].click(); // 5 sprints
    expect(text('.spin__value')).toBe('5');
    expect(text('.start__ends')).toMatch(/total 2 h 25 min$/);
  });

  it('the form starts a session with its settings', () => {
    $$('.choice input')[1].dispatchEvent(new Event('change', { bubbles: true })); // 50 minutes
    const select = $('#soundscape');
    select.value = 'rain';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    startFromForm({ task: 'Lab report writing' });
    expect(document.documentElement.dataset.screen).toBe('focus');
    expect(text('.ring__time')).toBe('50:00');
    expect(text('.ring__subtitle')).toBe('left of 50:00 · Lab report writing');
    expect(text('.sound__name')).toBe('Rainfall');
    expect($('.menubar__chips').hidden).toBe(false);
  });
});

describe('menus (fig 4.2 / 4.8)', () => {
  beforeEach(() => {
    ctx = mount();
    startFromForm({ task: 'Calculus revision' });
  });

  it('a click on a title opens its menu; disabled items are greyed, not removed', () => {
    openMenu('Session');
    expect($('.menubar__title.is-open').textContent).toBe('Session');
    const labels = menuItems().map((el) => el.querySelector('.menu__label').textContent);
    expect(labels).toEqual(['Pause', 'Add 5 minutes', 'Switch to break', 'Skip break', 'Sprint length', 'Start new session…', 'End session…']);
    expect(item('Skip break').getAttribute('aria-disabled')).toBe('true');
    expect(item('End session…').querySelector('.menu__key').textContent).toBe('Ctrl+E');
  });

  it('the timer keeps running while a menu is open', () => {
    openMenu('Session');
    vi.advanceTimersByTime(MIN);
    expect(text('.ring__time')).toBe('24:00');
  });

  it('Alt opens the first menu; arrows move; Enter runs the item; menu closes', () => {
    press('Alt', {}, window);
    expect(state().ui.menu).toBe(0);
    expect($('.menu__item.is-active .menu__label').textContent).toBe('Pause');
    press('ArrowDown', {}, window);
    expect($('.menu__item.is-active .menu__label').textContent).toBe('Add 5 minutes');
    press('Enter', {}, window);
    expect(state().ui.menu).toBe(null);
    expect(text('.ring__time')).toBe('30:00');
  });

  it('← → switch menus, Esc closes, and keys do not leak to shortcuts', () => {
    press('Alt', {}, window);
    press('ArrowRight', {}, window);
    expect($('.menubar__title.is-open').textContent).toBe('Sound');
    press(' ', { code: 'Space' }, window); // activates the highlighted item, does not pause
    expect(state().timer.paused).toBe(false);
    press('Alt', {}, window);
    press('ArrowLeft', {}, window);
    expect($('.menubar__title.is-open').textContent).toBe('Help');
    press('Escape', {}, window);
    expect(state().ui.menu).toBe(null);
  });

  it('Sprint length submenu: → opens it to the right, radio shows 25, Custom… asks for minutes', () => {
    press('Alt', {}, window);
    for (let i = 0; i < 3; i++) press('ArrowDown', {}, window); // Pause, +5, Switch, (Skip disabled) -> Sprint length
    expect($('.menu__item.is-active .menu__label').textContent).toBe('Sprint length');
    press('ArrowRight', {}, window);
    expect($('.menu--sub').hidden).toBe(false);
    expect(item('25 minutes', true).getAttribute('aria-checked')).toBe('true');
    press('ArrowDown', {}, window);
    press('ArrowDown', {}, window);
    press('Enter', {}, window);
    expect(state().ui.overlay).toEqual({ type: 'customLength' });
    const input = $('.dialog input[type="number"]');
    input.value = '40';
    $('.dialog form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(state().session.sprintMin).toBe(40);
    expect(state().ui.overlay).toBe(null);
  });

  it('Sound menu radio follows keys 1–4', () => {
    press('2');
    openMenu('Sound');
    expect(item('Rainfall').getAttribute('aria-checked')).toBe('true');
    expect(item('Brown noise').getAttribute('aria-checked')).toBe('false');
  });

  it('View check items follow H and G', () => {
    press('h');
    openMenu('View');
    expect(item('Gesture hints').getAttribute('aria-checked')).toBe('false');
    expect(item('Screen glow').getAttribute('aria-checked')).toBe('true');
    expect(item('Compact mode').getAttribute('aria-disabled')).toBe(null); // available during a session
  });

  it('Help › Gesture guide shows the menu map', () => {
    press('?');
    expect(text('.dialog__title')).toBe('Gesture guide');
    expect($$('.menumap__col').length).toBe(5);
    press('Escape');
    expect($('.dialog')).toBe(null);
  });
});

describe('thoughts', () => {
  beforeEach(() => {
    ctx = mount();
    startFromForm({ task: 'Calculus revision' });
  });

  function park(textValue) {
    press('t');
    const input = $('.capsule__input');
    expect(document.activeElement).toBe(input);
    input.value = textValue;
    $('.capsule').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('T opens a text field; typing does not trigger shortcuts; the thought appears on top', () => {
    press('t');
    const input = $('.capsule__input');
    const down = press(' ', { code: 'Space' }, input);
    expect(down.defaultPrevented).toBe(false);
    expect(state().timer.paused).toBe(false);
    input.value = 'Email TA about lab 4';
    $('.capsule').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    park('Check assignment deadline');
    expect($$('.thought').map((t) => t.firstChild.textContent)).toEqual(['Check assignment deadline', 'Email TA about lab 4']);
    expect(text('.thoughts .eyebrow')).toBe('Thoughts · 2');
  });

  it('L lists them; Ctrl+C copies all; Clear done removes ticked ones', () => {
    park('One');
    park('Two');
    press('c', { ctrlKey: true });
    expect(ctx.copied).toEqual(['Two\nOne']);
    expect(text('.toast')).toBe('Copied 2 thoughts');
    press('l');
    expect(text('.dialog__title')).toBe('Parked thoughts');
    $$('.thoughtlist .checklist__item input')[0].dispatchEvent(new Event('change', { bubbles: true }));
    $$('.dialog__actions button').find((b) => b.textContent === 'Clear done').click();
    expect(state().thoughts.map((t) => t.text)).toEqual(['One']);
  });
});

describe('ending a session and the Summary (fig 4.14)', () => {
  beforeEach(() => {
    ctx = mount();
    startFromForm({ task: 'Calculus revision' });
  });

  it('Ctrl+E asks first; confirming shows the Summary with timeline and narrative', () => {
    vi.advanceTimersByTime(10 * MIN);
    press(' ', { code: 'Space' }); // pause by key
    vi.advanceTimersByTime(2 * MIN);
    press(' ', { code: 'Space' });
    press('+');
    vi.advanceTimersByTime(5 * MIN);

    press('e', { ctrlKey: true });
    expect(text('.dialog__title')).toBe('End this session?');
    $$('.dialog__actions button').find((b) => b.textContent === 'End session').click();

    expect(document.documentElement.dataset.screen).toBe('summary');
    expect($('.menubar').hidden).toBe(true);
    expect(text('.summary__title')).toBe('Nice, steady work.');
    expect(text('.stat__value')).toBe('15m'); // 17 min elapsed − 2 min paused
    expect($$('.timeline__block').map((b) => b.className)).toEqual(['timeline__block timeline__block--early']);
    expect(text('.summary__note')).toBe('Sprint 1 was extended by 5 minutes from the keyboard. Paused once from the keyboard. Ended early during sprint 1.');
  });

  it('a session that runs to the end opens the Summary by itself', () => {
    press('Alt', {}, window);
    // set 1 sprint via the draft is not possible mid-session; end naturally: 4 × (25 + 5) − 5
    press('Escape', {}, window);
    vi.advanceTimersByTime((4 * 25 + 3 * 5) * MIN + 1000);
    expect(document.documentElement.dataset.screen).toBe('summary');
    expect(text('.stat__value')).toBe('1h 40m');
    expect($$('.timeline__block').length).toBe(7);
    expect(text('.summary__note')).toBe('No pauses or changes. The plan ran as set.');
  });

  it('“Done for now” returns to Start Session, which now lists this session', () => {
    press('e', { ctrlKey: true });
    $$('.dialog__actions button').find((b) => b.textContent === 'End session').click();
    $$('.summary__actions button').find((b) => b.textContent === 'Done for now').click();
    expect(document.documentElement.dataset.screen).toBe('start');
    expect(text('.recent__task')).toBe('Calculus revision');
    expect(text('.recent__meta')).toBe('4 × 25 min · Brown noise · today');
  });
});

describe('persistence', () => {
  it('returning users open on Start Session with their history, prefs and thoughts', () => {
    const storage = returningStorage();
    ctx = mount({ storage });
    startFromForm({ task: 'Lab report writing' });
    press('4');
    press('ArrowDown');
    press('e', { ctrlKey: true });
    $$('.dialog__actions button').find((b) => b.textContent === 'End session').click();
    ctx.app.destroy();

    ctx = mount({ storage });
    expect(document.documentElement.dataset.screen).toBe('start');
    expect(text('.recent__task')).toBe('Lab report writing');
    expect(state().sound).toMatchObject({ id: 'binaural', volume: 57 });
    expect($('#soundscape').value).toBe('binaural');
  });

  it('a running session survives a reload', () => {
    const storage = returningStorage();
    ctx = mount({ storage });
    startFromForm({ task: 'Reload me' });
    vi.advanceTimersByTime(3 * MIN);
    ctx.app.destroy();
    vi.advanceTimersByTime(10_000); // reloaded 10 s later

    ctx = mount({ storage });
    expect(document.documentElement.dataset.screen).toBe('focus');
    expect(text('.ring__subtitle')).toBe('left of 25:00 · Reload me');
    expect(text('.ring__time')).toBe('21:50');
  });

  it('after a long absence the session comes back paused at the time it was last seen', () => {
    const storage = returningStorage();
    ctx = mount({ storage });
    startFromForm({ task: 'Away' });
    vi.advanceTimersByTime(3 * MIN);
    ctx.app.destroy();
    vi.advanceTimersByTime(3 * 60 * MIN);

    ctx = mount({ storage });
    expect(text('.pill')).toBe('Paused · Sprint 1 of 4');
    expect(text('.ring__time')).toBe('22:00');
  });

  it('broken or blocked storage never breaks the app', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    ctx = mount({ storage: broken });
    // Nothing can be remembered, so every visit is a first visit.
    expect(document.documentElement.dataset.screen).toBe('welcome');
    $('.welcome__skip').click();
    startFromForm({ task: 'Still works' });
    expect(text('.ring__time')).toBe('25:00');
  });

  it('stores thoughts and sessions under versioned keys', () => {
    const storage = returningStorage();
    ctx = mount({ storage });
    startFromForm({ task: 'Keys' });
    press('t');
    $('.capsule__input').value = 'Buy printer paper';
    $('.capsule').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const saved = JSON.parse(storage.getItem(KEYS.thoughts));
    expect(saved[0]).toMatchObject({ text: 'Buy printer paper', sprintIndex: 1, done: false });
    expect(JSON.parse(storage.getItem(KEYS.active)).session.task).toBe('Keys');
  });
});
