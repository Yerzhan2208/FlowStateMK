import { tickState } from './timerCommands.js';
import { config } from '../config.js';

/**
 * Drives the timer from the wall clock. Stores `now` so the UI re-renders
 * the countdown; transitions (sprint -> break, ...) come from tickState().
 * Ticks again as soon as a hidden tab becomes visible, so the time is
 * never stale after the browser throttled us.
 */
export function startClock(store, { now = () => Date.now(), intervalMs = config.timer.tickMs } = {}) {
  function tick() {
    const t = now();
    const state = store.getState();
    const change = tickState(state, t);
    store.setState({ now: t, ...(change || {}) });
  }

  const id = setInterval(tick, intervalMs);
  const onVisible = () => document.visibilityState === 'visible' && tick();
  document.addEventListener('visibilitychange', onVisible);
  tick();

  return () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
