/**
 * Timer commands. Each route (key, button, menu, gesture, voice) dispatches
 * these by name; they only describe the state change.
 */
import * as T from './timer.js';
import { config } from '../config.js';

const running = (s) => T.isRunning(s.timer);

/** Merge a { timer, events } result into state. */
function apply(state, { timer, events }) {
  if (timer === state.timer && events.length === 0) return null;
  return { timer, log: events.length ? [...state.log, ...events] : state.log };
}

export function registerTimerCommands(bus) {
  bus.register({
    name: 'startSession',
    label: 'Start focusing',
    enabled: (s) => !running(s),
    run: (s, args, ctx) => {
      const session = { task: '', sound: s.sound.id, ...T.makePlan(args), ...args };
      const result = T.start(session, ctx.now());
      return { session, timer: result.timer, log: result.events };
    },
  });

  bus.register({
    name: 'togglePause',
    label: 'Pause / Resume',
    key: 'Space',
    enabled: running,
    run: (s, _args, ctx) => apply(s, T.togglePause(s.timer, ctx.now())),
  });

  bus.register({
    name: 'addFiveMinutes',
    label: 'Add 5 minutes',
    key: '+',
    enabled: running,
    run: (s, _args, ctx) => apply(s, T.addMinutes(s.timer, config.timer.addMinutes, ctx.now())),
  });

  bus.register({
    name: 'switchToBreak',
    label: 'Switch to break',
    key: 'B',
    enabled: (s) => s.timer.phase === 'focus',
    run: (s, _args, ctx) => apply(s, T.switchToBreak(s.timer, s.session, ctx.now())),
  });

  bus.register({
    name: 'switchToFocus',
    label: 'Switch to focus',
    key: 'F',
    enabled: (s) => s.timer.phase === 'break',
    run: (s, _args, ctx) => apply(s, T.switchToFocus(s.timer, s.session, ctx.now())),
  });

  bus.register({
    name: 'skipBreak',
    label: 'Skip break',
    key: 'S',
    enabled: (s) => s.timer.phase === 'break',
    run: (s, _args, ctx) => apply(s, T.skipBreak(s.timer, s.session, ctx.now())),
  });

  bus.register({
    name: 'setVolume',
    label: 'Volume',
    run: (s, { value }) => ({
      sound: { ...s.sound, volume: Math.round(Math.min(100, Math.max(0, value))), muted: false },
    }),
  });
}

/** Advance the timer to `now` (called by the clock, not by users). */
export function tickState(state, now) {
  if (!running(state)) return null;
  return apply(state, T.tick(state.timer, state.session, now));
}
