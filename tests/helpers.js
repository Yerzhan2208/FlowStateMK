import { createApp } from '../src/app.js';

export function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    dump: () => Object.fromEntries(data),
  };
}

/** Storage of a user who finished setup before. */
export function returningStorage() {
  return memoryStorage({ 'fsmk.v1.prefs': JSON.stringify({ setupDone: true }) });
}

export function mountDom() {
  document.body.innerHTML =
    '<div id="app"><header id="menu-root"></header><main id="screen-root"></main><div id="overlay-root"></div></div>';
}

/** Returning user by default (setup done). Pass firstVisit: true for the Welcome flow. */
export function mount({ storage, effects, firstVisit = false } = {}) {
  storage ??= firstVisit ? memoryStorage() : returningStorage();
  mountDom();
  const copied = [];
  const app = createApp(document, {
    storage,
    effects: effects ?? { copyText: (t) => copied.push(t), toggleFullscreen: () => {} },
  });
  return { app, storage, copied };
}

export function press(key, opts = {}, target = document.activeElement ?? window) {
  const init = { key, code: opts.code ?? '', bubbles: true, cancelable: true, ...opts };
  const down = new KeyboardEvent('keydown', init);
  (target ?? window).dispatchEvent(down);
  (target ?? window).dispatchEvent(new KeyboardEvent('keyup', init));
  return down;
}

export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => [...document.querySelectorAll(sel)];
export const text = (sel) => $(sel)?.textContent;

/** Start a session from the Start screen's form, like a user would. */
export function startFromForm(fields = {}) {
  const task = $('.newsession input[name="task"]');
  if (fields.task != null) {
    task.value = fields.task;
    task.dispatchEvent(new Event('input', { bubbles: true }));
  }
  $('.newsession').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}
