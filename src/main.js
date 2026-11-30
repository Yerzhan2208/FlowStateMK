import './styles/tokens.css';
import './styles/base.css';
import './styles/focus.css';
import './styles/screens.css';

import { createApp } from './app.js';

const app = createApp(document);

if (import.meta.env.DEV) {
  // Handy in the browser console while building: __fsmk.bus.dispatch('switchToBreak')
  window.__fsmk = app;
}
