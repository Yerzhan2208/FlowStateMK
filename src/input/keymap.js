/**
 * Key event -> command (pure). Only plain keys here; Ctrl/Alt combinations
 * arrive with the menu bar in Phase 2.
 *
 * `editable` is true when focus is in a text field: shortcuts are off then,
 * so typing a thought never pauses the timer.
 */
export function keyToCommand(e, editable = false) {
  if (editable) return null;
  if (e.ctrlKey || e.altKey || e.metaKey) return null;

  if (e.key === ' ' || e.code === 'Space') return { name: 'togglePause' };
  // "+" needs Shift on most layouts, so also accept the unshifted "=" key and the numpad.
  if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') return { name: 'addFiveMinutes' };

  switch ((e.key || '').toLowerCase()) {
    case 'b':
      return { name: 'switchToBreak' };
    case 'f':
      return { name: 'switchToFocus' };
    case 's':
      return { name: 'skipBreak' };
    default:
      return null;
  }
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
