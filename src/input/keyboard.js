import { keyToCommand, isEditable } from './keymap.js';

/**
 * Routes key presses to the command bus.
 *
 * Space is taken over globally: if a button has focus (e.g. after clicking
 * "+ 5 min"), the browser would otherwise "click" that button on Space
 * instead of pausing. We cancel both keydown and keyup so only the pause runs.
 */
export function attachKeyboard(target, bus) {
  function onKeyDown(e) {
    const cmd = keyToCommand(e, isEditable(e.target));
    if (!cmd) return;
    e.preventDefault();
    if (e.repeat) return;
    bus.dispatch(cmd.name, cmd.args ?? {}, { source: 'key' });
  }

  function onKeyUp(e) {
    if ((e.key === ' ' || e.code === 'Space') && !isEditable(e.target)) e.preventDefault();
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  return () => {
    target.removeEventListener('keydown', onKeyDown);
    target.removeEventListener('keyup', onKeyUp);
  };
}
