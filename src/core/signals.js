/**
 * Tiny event hub for "something was recognised" events (gesture seen, phrase
 * heard). Commands still go through the bus; this only lets screens such as
 * the tutorial react to recognition itself, even when no command applies.
 */
export function createSignals() {
  const listeners = new Set();
  return {
    emit(event) {
      for (const fn of [...listeners]) fn(event);
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
