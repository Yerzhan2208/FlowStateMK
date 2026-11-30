import { describe, it, expect, vi } from 'vitest';
import { createStore, initialState } from '../src/core/store.js';

describe('store', () => {
  it('shallow-merges partial updates and keeps other keys', () => {
    const store = createStore({ a: 1, b: 2 });
    store.setState({ a: 5 });
    expect(store.getState()).toEqual({ a: 5, b: 2 });
  });

  it('accepts an updater function', () => {
    const store = createStore({ n: 1 });
    store.setState((s) => ({ n: s.n + 1 }));
    expect(store.getState().n).toBe(2);
  });

  it('notifies every listener with next and prev state', () => {
    const store = createStore({ n: 1 });
    const fn = vi.fn();
    store.subscribe(fn);
    store.setState({ n: 2 });
    expect(fn).toHaveBeenCalledWith({ n: 2 }, { n: 1 });
  });

  it('selector subscriptions fire only when the slice changes', () => {
    const store = createStore({ timer: { t: 1 }, sound: { v: 1 } });
    const fn = vi.fn();
    store.subscribe((s) => s.timer, fn);
    store.setState({ sound: { v: 2 } });
    expect(fn).not.toHaveBeenCalled();
    store.setState({ timer: { t: 2 } });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('unsubscribe stops notifications', () => {
    const store = createStore({ n: 1 });
    const fn = vi.fn();
    const off = store.subscribe(fn);
    off();
    store.setState({ n: 2 });
    expect(fn).not.toHaveBeenCalled();
  });

  it('initial state has the slices later phases rely on', () => {
    const s = initialState();
    expect(Object.keys(s)).toEqual(
      expect.arrayContaining(['screen', 'session', 'timer', 'sound', 'thoughts', 'view', 'status', 'ui', 'log']),
    );
    expect(s.timer.phase).toBe('idle');
  });
});
