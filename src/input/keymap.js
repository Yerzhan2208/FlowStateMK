/**
 * Key event -> command (pure). Keys from the menu map (fig 4.2) and the
 * CLAUDE.md command table. Alt (open menu) is handled in keyboard.js
 * because it fires on key-up.
 *
 * `editable` is true when focus is in a text field: shortcuts are off then,
 * so typing a thought never pauses the timer.
 */
const SOUND_KEYS = { 1: 'brown', 2: 'rain', 3: 'pink', 4: 'binaural' };

const PLAIN = {
  b: 'switchToBreak',
  f: 'switchToFocus',
  s: 'skipBreak',
  m: 'mute',
  t: 'parkThought',
  l: 'showThoughts',
  c: 'toggleCompact',
  h: 'toggleHints',
  g: 'toggleGlow',
};

const CTRL = { n: 'startNewSession', e: 'endSession', c: 'copyAll' };

export function keyToCommand(e, editable = false) {
  if (editable) return null;
  const key = e.key || '';

  if (key === 'F11') return { name: 'toggleFullscreen' };

  if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
    const name = CTRL[key.toLowerCase()];
    return name ? { name } : null;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return null;

  if (key === ' ' || e.code === 'Space') return { name: 'togglePause' };
  // "+" needs Shift on most layouts, so also accept the unshifted "=" key and the numpad.
  if (key === '+' || key === '=' || e.code === 'NumpadAdd') return { name: 'addFiveMinutes' };
  if (key === '?') return { name: 'gestureGuide' };
  if (key === '`' || e.code === 'Backquote') return { name: 'toggleGestureDebug' };
  if (key === 'ArrowUp') return { name: 'volumeUp', repeat: true };
  if (key === 'ArrowDown') return { name: 'volumeDown', repeat: true };
  if (SOUND_KEYS[key]) return { name: 'selectSound', args: { id: SOUND_KEYS[key] } };

  const name = PLAIN[key.toLowerCase()];
  return name ? { name } : null;
}

/** True when the element takes text input, so plain keys must reach it. */
export function isEditable(el) {
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag !== 'input') return false;
  const type = (el.type || 'text').toLowerCase();
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image'].includes(type);
}

/** Arrow keys move between radio buttons natively; don't take them over there. */
export function ownsArrows(el) {
  return Boolean(el && el.tagName && el.tagName.toLowerCase() === 'input' && (el.type || '').toLowerCase() === 'radio');
}
