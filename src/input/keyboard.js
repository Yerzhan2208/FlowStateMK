import { keyToCommand, isEditable, ownsArrows } from './keymap.js';

/**
 * Routes key presses to the command bus.
 *
 * - A shortcut only takes the key when its command is enabled. Otherwise the
 *   browser keeps its default (e.g. Space ticks a checkbox on Start Session).
 * - Space is taken over while a session runs: if a button has focus, the
 *   browser would otherwise "click" it instead of pausing. Both keydown and
 *   keyup are cancelled so only the pause runs.
 * - While a menu is open, the menu bar handles keys. While a dialog or
 *   overlay is open, only Esc (close) is handled here.
 * - Alt on its own opens the menu bar, on key-up, so Alt+Tab etc. don't.
 * - Ctrl+C copies thoughts only when no text is selected.
 */
export function attachKeyboard(target, bus, store) {
  let altAlone = false;
  let spaceTaken = false;

  function onKeyDown(e) {
    const state = store.getState();

    if (e.key === 'Alt') {
      altAlone = !e.repeat;
      e.preventDefault(); // stop Chrome on Windows from focusing its own menu
      return;
    }
    altAlone = false;

    if (state.ui.menu != null) return; // menuBar.js handles keys
    if (state.ui.overlay) {
      if (e.key === 'Escape') {
        e.preventDefault();
        bus.dispatch('closeOverlay', {}, { source: 'key' });
      } else if (state.ui.overlay.type === 'away' && (e.key === ' ' || e.code === 'Space')) {
        // "Resume · Space" in the Welcome back box (fig 4.12)
        e.preventDefault();
        spaceTaken = true;
        if (e.repeat) return;
        bus.dispatch('closeOverlay', {}, { source: 'key' });
        if (bus.isEnabled('togglePause') && store.getState().timer.paused) bus.dispatch('togglePause', {}, { source: 'key' });
      }
      return;
    }

    const cmd = keyToCommand(e, isEditable(e.target));
    if (!cmd) return;
    if (cmd.name === 'copyAll' && hasSelection(target)) return;
    if (cmd.repeat && ownsArrows(e.target)) return;
    if (!bus.isEnabled(cmd.name)) return;

    e.preventDefault();
    if (cmd.name === 'togglePause') spaceTaken = true;
    if (e.repeat && !cmd.repeat) return;
    bus.dispatch(cmd.name, cmd.args ?? {}, { source: 'key' });
  }

  function onKeyUp(e) {
    if (e.key === 'Alt') {
      if (altAlone) {
        e.preventDefault();
        if (bus.isEnabled('openMenu')) bus.dispatch('openMenu', {}, { source: 'key' });
      }
      altAlone = false;
      return;
    }
    if ((e.key === ' ' || e.code === 'Space') && spaceTaken) {
      e.preventDefault();
      spaceTaken = false;
    }
  }

  // Leaving the window with Alt held (Alt+Tab) must not open the menu later.
  const onBlur = () => {
    altAlone = false;
  };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);
  return () => {
    target.removeEventListener('keydown', onKeyDown);
    target.removeEventListener('keyup', onKeyUp);
    target.removeEventListener('blur', onBlur);
  };
}

function hasSelection(target) {
  try {
    const sel = (target.getSelection ?? target.defaultView?.getSelection)?.call(target);
    return Boolean(sel && String(sel).length > 0);
  } catch {
    return false;
  }
}
