import { describe, it, expect } from 'vitest';
import { createStore, initialState } from '../src/core/store.js';
import { createCommandBus } from '../src/core/commands.js';
import { registerTimerCommands } from '../src/core/timerCommands.js';
import { registerAppCommands } from '../src/core/appCommands.js';
import { MENUS, resolveMenu } from '../src/core/menuModel.js';
import { keyToCommand } from '../src/input/keymap.js';

function setup() {
  const store = createStore(initialState(0));
  const bus = createCommandBus(store, { now: () => 0 });
  registerTimerCommands(bus);
  registerAppCommands(bus);
  return { store, bus };
}

function walk(items, out = []) {
  for (const it of items) {
    if (it.sep) continue;
    if (it.submenu) walk(it.submenu, out);
    else out.push(it);
  }
  return out;
}

describe('menu map (report 4.3)', () => {
  it('has five one-word titles in order', () => {
    expect(MENUS.map((m) => m.title)).toEqual(['Session', 'Sound', 'Thoughts', 'View', 'Help']);
  });

  it('each menu has 4–7 items and at most two levels', () => {
    for (const m of MENUS) {
      const n = m.items.filter((i) => !i.sep).length;
      expect(n, m.title).toBeGreaterThanOrEqual(4);
      expect(n, m.title).toBeLessThanOrEqual(7);
      for (const i of m.items) for (const s of i.submenu ?? []) expect(s.submenu).toBeUndefined();
    }
  });

  it('exactly two items open a second level', () => {
    expect(MENUS.flatMap((m) => m.items).filter((i) => i.submenu).length).toBe(2);
  });

  it('every menu item names a registered command', () => {
    const { store, bus } = setup();
    for (let i = 0; i < MENUS.length; i++) {
      for (const it of walk(resolveMenu(i, store.getState(), bus).items)) {
        expect(bus.get(it.command), it.label).toBeTruthy();
      }
    }
  });
});

describe('CLAUDE.md command table: each command is in the menu with the same key', () => {
  const TABLE = [
    ['togglePause', 'Space', { key: ' ', code: 'Space' }],
    ['addFiveMinutes', '+', { key: '+' }],
    ['switchToBreak', 'B', { key: 'b' }],
    ['skipBreak', 'S', { key: 's' }],
    ['startNewSession', 'Ctrl+N', { key: 'n', ctrlKey: true }],
    ['endSession', 'Ctrl+E', { key: 'e', ctrlKey: true }],
    ['volumeUp', '↑', { key: 'ArrowUp' }],
    ['volumeDown', '↓', { key: 'ArrowDown' }],
    ['mute', 'M', { key: 'm' }],
    ['parkThought', 'T', { key: 't' }],
    ['showThoughts', 'L', { key: 'l' }],
    ['toggleCompact', 'C', { key: 'c' }],
    ['toggleHints', 'H', { key: 'h' }],
    ['toggleGlow', 'G', { key: 'g' }],
    ['copyAll', 'Ctrl+C', { key: 'c', ctrlKey: true }],
    ['toggleFullscreen', 'F11', { key: 'F11' }],
    ['gestureGuide', '?', { key: '?' }],
  ];

  const { store, bus } = setup();
  const all = MENUS.flatMap((_, i) => walk(resolveMenu(i, store.getState(), bus).items));

  for (const [command, key, event] of TABLE) {
    it(`${command} · ${key}`, () => {
      const entry = all.find((it) => it.command === command);
      expect(entry, 'in a menu').toBeTruthy();
      expect(entry.key).toBe(key);
      expect(keyToCommand(event)?.name).toBe(command);
    });
  }

  it('selectSound 1–4 are radio items keyed 1–4', () => {
    const sounds = all.filter((it) => it.command === 'selectSound');
    expect(sounds.map((s) => s.key)).toEqual(['1', '2', '3', '4']);
    expect(sounds.every((s) => s.kind === 'radio')).toBe(true);
    expect(['1', '2', '3', '4'].map((k) => keyToCommand({ key: k }).args.id)).toEqual(['brown', 'rain', 'pink', 'binaural']);
  });

  it('switch to focus (F) replaces switch to break in the menu during a break', () => {
    const s = { ...store.getState(), timer: { ...store.getState().timer, phase: 'break' } };
    const item = resolveMenu(0, s, bus).items[2];
    expect(item).toMatchObject({ command: 'switchToFocus', label: 'Switch to focus', key: 'F' });
  });

  it('Skip break is disabled during focus, enabled during a break', () => {
    const base = store.getState();
    const session = { id: 'x', sprintMin: 25, sprints: 4, breakMin: 5 };
    const focus = { ...base, session, timer: { ...base.timer, phase: 'focus' } };
    const brk = { ...base, session, timer: { ...base.timer, phase: 'break' } };
    expect(resolveMenu(0, focus, bus).items[3].enabled).toBe(false);
    expect(resolveMenu(0, brk, bus).items[3].enabled).toBe(true);
  });
});
