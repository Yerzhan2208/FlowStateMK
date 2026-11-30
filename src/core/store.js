/**
 * Minimal observable store. State is replaced, never mutated, so
 * subscribers can compare slices by reference.
 */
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

/** Initial app state. Slices get filled in by later phases. */
export function initialState() {
  return {
    screen: 'start',
    session: null,
    timer: { phase: 'idle', paused: false, sprintIndex: 0, durationMs: 0, endsAt: null, remainingMs: 0 },
    sound: { id: 'brown', volume: 62, muted: false },
    thoughts: [],
    view: { compact: false, hints: true, glow: true, presence: 60, fullscreen: false },
    status: { hand: 'off', mic: 'off', face: 'off' },
    ui: { menu: null, overlay: null },
    log: [],
  };
}
