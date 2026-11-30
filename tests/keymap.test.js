import { describe, it, expect } from 'vitest';
import { keyToCommand, isEditable } from '../src/input/keymap.js';

const key = (k, extra = {}) => keyToCommand({ key: k, code: '', ...extra });

describe('keyToCommand', () => {
  it('maps the Phase 1 keys from the CLAUDE.md table', () => {
    expect(key(' ', { code: 'Space' })).toEqual({ name: 'togglePause' });
    expect(key('+')).toEqual({ name: 'addFiveMinutes' });
    expect(key('b')).toEqual({ name: 'switchToBreak' });
    expect(key('f')).toEqual({ name: 'switchToFocus' });
    expect(key('s')).toEqual({ name: 'skipBreak' });
  });

  it('accepts "+" without Shift and on the numpad', () => {
    expect(key('=')).toEqual({ name: 'addFiveMinutes' });
    expect(key('+', { code: 'NumpadAdd' })).toEqual({ name: 'addFiveMinutes' });
  });

  it('is case-insensitive (Caps Lock / Shift)', () => {
    expect(key('B')).toEqual({ name: 'switchToBreak' });
  });

  it('ignores modifier combos (browser and Phase 2 menu shortcuts)', () => {
    expect(key('b', { ctrlKey: true })).toBeNull();
    expect(key('f', { metaKey: true })).toBeNull();
    expect(key('s', { altKey: true })).toBeNull();
  });

  it('ignores everything while typing in a text field', () => {
    expect(keyToCommand({ key: ' ', code: 'Space' }, true)).toBeNull();
    expect(keyToCommand({ key: 'b' }, true)).toBeNull();
  });

  it('ignores unmapped keys', () => {
    expect(key('x')).toBeNull();
    expect(key('Enter')).toBeNull();
  });
});

describe('isEditable', () => {
  it('treats text inputs, textareas and contenteditable as editable', () => {
    expect(isEditable({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isEditable({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isEditable({ tagName: 'DIV', isContentEditable: true })).toBe(true);
  });

  it('does not treat buttons, sliders or checkboxes as editable', () => {
    expect(isEditable({ tagName: 'BUTTON' })).toBe(false);
    expect(isEditable({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isEditable({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(isEditable(null)).toBe(false);
  });
});
