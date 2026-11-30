import './styles/tokens.css';
import './styles/base.css';

import { createStore, initialState } from './core/store.js';
import { createCommandBus } from './core/commands.js';

export const store = createStore(initialState());
export const bus = createCommandBus(store);

// Phase 1 onward: register commands, mount screens, attach keyboard input.

if (import.meta.env.DEV) {
  // Handy in the browser console while building: __fsmk.bus.dispatch(...)
  window.__fsmk = { store, bus };
}
