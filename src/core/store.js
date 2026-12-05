/**
 * Minimal observable store. State is replaced, never mutated, so
 * subscribers can compare slices by reference.
 */
import { createTimer } from './timer.js';
import { defaultDraft } from './session.js';

export function createStore(initialState = {}) {
  let state = initialState;
  const listeners = new Set();

  function getState() {
    return state;
  }

  /** Accepts a partial object or an updater (state) => partial. Shallow-merges. */
  function setState(update) {
    const partial = typeof update === 'function' ? update(state) : update;
    if (!partial || partial === state) return;
    const prev = state;
    state = { ...state, ...partial };
    for (const listener of [...listeners]) listener(state, prev);
  }

  /**
   * subscribe(listener) runs on every change.
   * subscribe(selector, listener) runs only when selector(state) changes (by ===).
   * Returns an unsubscribe function.
   */
  function subscribe(selectorOrListener, maybeListener) {
    let listener;
    if (maybeListener) {
      const selector = selectorOrListener;
      listener = (next, prev) => {
        const a = selector(next);
        const b = selector(prev);
        if (a !== b) maybeListener(a, b, next);
      };
    } else {
      listener = selectorOrListener;
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return { getState, setState, subscribe };
}

/** Initial app state. */
export function initialState(now = Date.now()) {
  return {
    screen: 'start', // 'welcome' | 'tutorial' | 'start' | 'focus' | 'summary'
    setupDone: false,
    now,
    session: null,
    timer: createTimer(),
    draft: defaultDraft(),
    history: [], // finished sessions, newest first
    lastSummaryId: null,
    sound: { id: 'brown', volume: 62, muted: false },
    thoughts: [], // all thoughts, each tagged with its sessionId
    view: { compact: false, hints: true, glow: true, presence: 60, hand: 'either', palmHoldMs: 1000, fullscreen: false },
    status: { hand: 'off', mic: 'off', face: 'off' },
    // Device state: 'off' | 'starting' | 'on' | 'denied' | 'error' | 'unsupported'
    devices: { camera: 'off', mic: 'off' },
    gesture: { palm: 0, volume: null }, // feedback for the hold ring and the volume overlay
    ui: { menu: null, overlay: null, toast: null, returnTo: null },
    log: [], // current session's events
  };
}
