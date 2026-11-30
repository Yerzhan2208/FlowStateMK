import { describe, it, expect } from 'vitest';
import { createPersistence, restoreActive, RESUME_GRACE_MS } from '../src/core/persistence.js';
import { memoryStorage } from './helpers.js';
import * as T from '../src/core/timer.js';

const MIN = 60_000;

describe('createPersistence', () => {
  it('round-trips JSON and removes on null', () => {
    const p = createPersistence(memoryStorage());
    p.write('k', { a: 1 });
    expect(p.read('k', null)).toEqual({ a: 1 });
    p.write('k', null);
    expect(p.read('k', 'fallback')).toBe('fallback');
  });

  it('returns the fallback for corrupt data', () => {
    const p = createPersistence(memoryStorage({ k: '{not json' }));
    expect(p.read('k', [])).toEqual([]);
  });

  it('never throws when storage throws', () => {
    const p = createPersistence({
      getItem() {
        throw new Error('x');
      },
      setItem() {
        throw new Error('x');
      },
      removeItem() {
        throw new Error('x');
      },
    });
    expect(p.read('k', 1)).toBe(1);
    expect(p.write('k', 2)).toBe(false);
  });
});

describe('restoreActive', () => {
  const plan = T.makePlan();
  const saved = (savedAt) => ({ session: { id: 's', ...plan }, timer: T.start(plan, 0).timer, log: [], savedAt });

  it('keeps a running session running after a short reload', () => {
    const s = saved(5 * MIN);
    expect(restoreActive(s, 5 * MIN + RESUME_GRACE_MS - 1)).toBe(s);
  });

  it('pauses at the last-seen time after a long absence', () => {
    const r = restoreActive(saved(5 * MIN), 5 * MIN + RESUME_GRACE_MS + 1);
    expect(r.timer.paused).toBe(true);
    expect(r.timer.remainingMs).toBe(20 * MIN);
    expect(r.log.at(-1)).toEqual({ type: 'pause', at: 5 * MIN });
  });

  it('ignores missing or finished sessions', () => {
    expect(restoreActive(null, 0)).toBe(null);
    expect(restoreActive({ session: {}, timer: T.createTimer(), savedAt: 0 }, 0)).toBe(null);
  });
});
