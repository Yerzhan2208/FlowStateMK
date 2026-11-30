import { tickState } from './timerCommands.js';
import { config } from '../config.js';

/**
 * Drives the timer from the wall clock. Stores `now` so the UI re-renders
 * the countdown; transitions (sprint -> break, ...) come from tickState().
 * Ticks again as soon as a hidden tab becomes visible, so the time is
 * never stale after the browser throttled us.
 *
 * Returns a stop function; stop.tick() advances immediately (compact mode
 * calls it from the Picture-in-Picture window's animation frames, because
 * timers in a hidden main tab are throttled).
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

  const stop = () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', onVisible);
  };
  stop.tick = tick;
  return stop;
}
