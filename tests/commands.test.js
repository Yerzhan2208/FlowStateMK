import { describe, it, expect, vi } from 'vitest';
import { createStore } from '../src/core/store.js';
import { createCommandBus } from '../src/core/commands.js';

function setup() {
  const store = createStore({ count: 0, phase: 'focus' });
  const bus = createCommandBus(store);
  bus.register({ name: 'inc', label: 'Increment', key: '+', run: (s, args) => ({ count: s.count + (args.by ?? 1) }) });
  bus.register({
    name: 'skipBreak',
    label: 'Skip break',
    key: 'S',
    enabled: (s) => s.phase === 'break',
    run: () => ({ phase: 'focus' }),
  });
  return { store, bus };
}

describe('command bus', () => {
  it('dispatch runs the command and updates state', () => {
    const { store, bus } = setup();
    expect(bus.dispatch('inc', { by: 2 })).toBe(true);
    expect(store.getState().count).toBe(2);
  });

  it('gives the same result whatever the source', () => {
    const results = ['key', 'menu', 'gesture', 'voice'].map((source) => {
      const { store, bus } = setup();
      bus.dispatch('inc', {}, { source });
      return store.getState();
    });
    for (const r of results) expect(r).toEqual(results[0]);
  });

  it('disabled commands do not run and return false', () => {
    const { store, bus } = setup();
    expect(bus.isEnabled('skipBreak')).toBe(false);
    expect(bus.dispatch('skipBreak')).toBe(false);
    expect(store.getState().phase).toBe('focus');
    store.setState({ phase: 'break' });
    expect(bus.isEnabled('skipBreak')).toBe(true);
  });

  it('unknown commands return false without throwing', () => {
    const { bus } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(bus.dispatch('nope')).toBe(false);
    warn.mockRestore();
  });

  it('observers receive name, args and source', () => {
    const { bus } = setup();
    const fn = vi.fn();
    bus.onDispatch(fn);
    bus.dispatch('inc', { by: 1 }, { source: 'voice' });
    expect(fn).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'inc', args: { by: 1 }, source: 'voice' }),
      expect.any(Object),
    );
  });

  it('rejects duplicate names', () => {
    const { bus } = setup();
    expect(() => bus.register({ name: 'inc', run: () => {} })).toThrow();
  });

  it('list exposes label and key for menus', () => {
    const { bus } = setup();
    expect(bus.list().map((c) => [c.name, c.label, c.key])).toContainEqual(['skipBreak', 'Skip break', 'S']);
  });
});
