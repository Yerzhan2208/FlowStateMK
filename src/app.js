import { createStore, initialState } from './core/store.js';
import { createCommandBus } from './core/commands.js';
import { registerTimerCommands } from './core/timerCommands.js';
import { startClock } from './core/clock.js';
import { attachKeyboard } from './input/keyboard.js';
import { mountMenuBar } from './ui/menuBar.js';
import { mountFocusScreen } from './ui/screens/focus.js';
import { config } from './config.js';

/**
 * Builds the app into the given document. Separate from main.js so tests
 * can mount it in jsdom with a fake clock.
 */
export function createApp(doc = document, { now = () => Date.now() } = {}) {
  const store = createStore(initialState());
  const bus = createCommandBus(store, { now });
  registerTimerCommands(bus);

  const cleanups = [];

  // Theme attributes live on <html> so tokens.css can swap the palette.
  const html = doc.documentElement;
  const applyTheme = (s) => {
    html.dataset.phase = s.timer.phase === 'break' ? 'break' : 'focus';
    html.dataset.glow = s.view.glow ? 'on' : 'off';
  };
  applyTheme(store.getState());
  cleanups.push(store.subscribe(applyTheme));

  cleanups.push(mountMenuBar(doc.getElementById('menu-root'), store));
  cleanups.push(mountFocusScreen(doc.getElementById('screen-root'), { store, bus, now }));
  cleanups.push(attachKeyboard(doc.defaultView ?? window, bus));

  // Phase 1 only: no Start Session screen yet, so open a default
  // 4 × 25 session, paused at 25:00. Space starts it.
  // Replaced by Start Session in Phase 2.
  bus.dispatch('startSession', {
    task: 'Focus session',
    sprintMin: config.timer.defaultSprintMinutes,
    sprints: config.timer.defaultSprints,
    breakMin: config.timer.breakMinutes,
  }, { source: 'auto' });
  bus.dispatch('togglePause', {}, { source: 'auto' });

  cleanups.push(startClock(store, { now }));

  return {
    store,
    bus,
    destroy: () => cleanups.forEach((fn) => fn && fn()),
  };
}
