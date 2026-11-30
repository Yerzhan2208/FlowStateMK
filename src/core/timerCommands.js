/**
 * Timer commands. Each route (key, button, menu, gesture, voice) dispatches
 * these by name; they only describe the state change.
 */
import * as T from './timer.js';
import { applyTimer } from './session.js';
import { config } from '../config.js';

const running = (s) => Boolean(s.session) && T.isRunning(s.timer);

export function registerTimerCommands(bus) {
  bus.register({
    name: 'togglePause',
    label: 'Pause / Resume',
    key: 'Space',
    enabled: running,
    run: (s, _args, ctx) => applyTimer(s, T.togglePause(s.timer, ctx.now()), ctx.now()),
  });

  bus.register({
    name: 'addFiveMinutes',
    label: 'Add 5 minutes',
    key: '+',
    enabled: running,
    run: (s, _args, ctx) => applyTimer(s, T.addMinutes(s.timer, config.timer.addMinutes, ctx.now()), ctx.now()),
  });

  bus.register({
    name: 'switchToBreak',
    label: 'Switch to break',
    key: 'B',
    enabled: (s) => running(s) && s.timer.phase === 'focus',
    run: (s, _args, ctx) => applyTimer(s, T.switchToBreak(s.timer, s.session, ctx.now()), ctx.now()),
  });

  bus.register({
    name: 'switchToFocus',
    label: 'Switch to focus',
    key: 'F',
    enabled: (s) => running(s) && s.timer.phase === 'break',
    run: (s, _args, ctx) => {
      const now = ctx.now();
      const result = applyTimer(s, T.switchToFocus(s.timer, s.session, now), now);
      if (result?.timer?.restored) {
        // Say what happened: the accidental break was undone, not a new sprint.
        const left = Math.ceil(result.timer.remainingMs / 1000);
        const mmss = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
        result.ui = { ...s.ui, toast: { text: `Back to sprint ${result.timer.sprintIndex} · ${mmss} left`, at: now } };
      }
      return result;
    },
  });

  bus.register({
    name: 'skipBreak',
    label: 'Skip break',
    key: 'S',
    enabled: (s) => running(s) && s.timer.phase === 'break',
    run: (s, _args, ctx) => applyTimer(s, T.skipBreak(s.timer, s.session, ctx.now()), ctx.now()),
  });
}

/** Advance the timer to `now` (called by the clock, not by users). */
export function tickState(state, now) {
  if (!running(state)) return null;
  return applyTimer(state, T.tick(state.timer, state.session, now), now);
}
