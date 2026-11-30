import { describe, it, expect } from 'vitest';
import { brownNoise, pinkNoise, rainNoise, whiteNoise, volumeToGain, binauralFrequencies } from '../src/audio/generators.js';
import { audibleSound, chimeCues } from '../src/audio/cues.js';
import { attachSound } from '../src/audio/soundController.js';
import { createStore, initialState } from '../src/core/store.js';
import * as T from '../src/core/timer.js';

const MIN = 60_000;

function seeded(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Average power in low vs high halves of the spectrum, via first differences. */
function smoothness(data) {
  let diff = 0;
  let total = 0;
  for (let i = 1; i < data.length; i++) {
    diff += (data[i] - data[i - 1]) ** 2;
    total += data[i] ** 2;
  }
  return diff / total; // low = mostly low frequencies
}

describe('noise generators', () => {
  const N = 48_000;
  it('stay within [-1, 1] and are not silent', () => {
    for (const fill of [(a) => brownNoise(a, seeded()), (a) => pinkNoise(a, seeded()), (a) => rainNoise(a, 48_000, seeded())]) {
      const a = fill(new Float32Array(N));
      const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.5);
      expect(peak).toBeLessThanOrEqual(0.9 + 1e-6);
    }
  });

  it('brown is darker than pink, which is darker than white', () => {
    const w = smoothness(whiteNoise(new Float32Array(N), seeded()));
    const p = smoothness(pinkNoise(new Float32Array(N), seeded()));
    const b = smoothness(brownNoise(new Float32Array(N), seeded()));
    expect(b).toBeLessThan(p);
    expect(p).toBeLessThan(w);
  });

  it('binaural beat: one carrier per ear, 10 Hz apart', () => {
    expect(binauralFrequencies(200, 10)).toEqual({ left: 200, right: 210 });
  });
});

describe('volumeToGain', () => {
  it('is 0 when muted or at 0, rises faster near the top', () => {
    expect(volumeToGain(62, true)).toBe(0);
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(100)).toBeCloseTo(0.6);
    expect(volumeToGain(50)).toBeCloseTo(0.15);
    expect(volumeToGain(150)).toBeCloseTo(0.6);
  });
});

function running(phase = 'focus', at = 0, extra = {}) {
  const plan = T.makePlan();
  let t = T.start(plan, at).timer;
  if (phase === 'break') t = T.switchToBreak(t, plan, at).timer;
  return {
    ...initialState(at),
    now: at,
    session: { id: 's', ...plan, options: { chime: true }, ...extra.session },
    timer: t,
    sound: { id: 'brown', volume: 62, muted: false, ...extra.sound },
  };
}

describe('audibleSound', () => {
  it('plays the chosen sound in focus, rainfall in breaks, nothing when paused or idle', () => {
    expect(audibleSound(running('focus'))).toBe('brown');
    expect(audibleSound(running('break'))).toBe('rain');
    const s = running('focus');
    expect(audibleSound({ ...s, timer: T.pause(s.timer, 1).timer })).toBe(null);
    expect(audibleSound(initialState(0))).toBe(null);
    expect(audibleSound(running('break', 0, { sound: { id: 'none' } }))).toBe(null);
  });
});

describe('chimeCues', () => {
  it('chimes when a sprint runs out, not when it is switched early', () => {
    const prev = running('focus', 0);
    const plan = prev.session;
    const atEnd = { ...prev, now: 25 * MIN, timer: T.tick(prev.timer, plan, 25 * MIN).timer };
    expect(chimeCues(prev, atEnd, 25 * MIN)).toEqual(['sprintEnd']);

    const early = { ...prev, now: 10 * MIN, timer: T.switchToBreak(prev.timer, plan, 10 * MIN).timer };
    expect(chimeCues(prev, early, 10 * MIN)).toEqual([]);
  });

  it('chimes once when a break crosses 30 s left', () => {
    const a = { ...running('break', 0), now: 4 * MIN + 29_000 };
    const b = { ...a, now: 4 * MIN + 30_500 };
    expect(chimeCues(a, b, b.now)).toEqual(['breakEnding']);
    const c = { ...b, now: 4 * MIN + 31_000 };
    expect(chimeCues(b, c, c.now)).toEqual([]);
  });

  it('respects the "Soft chime at the end" option', () => {
    const prev = running('focus', 0, { session: { options: { chime: false } } });
    const next = { ...prev, timer: T.tick(prev.timer, prev.session, 25 * MIN).timer };
    expect(chimeCues(prev, next, 25 * MIN)).toEqual([]);
  });
});

describe('attachSound', () => {
  it('drives the engine from state only', () => {
    const calls = [];
    const engine = {
      unlock: () => calls.push('unlock'),
      setSound: (id) => calls.push(`sound:${id}`),
      setVolume: (v, m) => calls.push(`vol:${v}:${m}`),
      chime: () => calls.push('chime'),
    };
    const store = createStore(initialState(0));
    const off = attachSound(store, engine, { now: () => 0, target: null });
    expect(calls).toContain('sound:null');
    store.setState(running('focus', 0));
    expect(calls.at(-1)).toBe('sound:brown');
    store.setState((s) => ({ sound: { ...s.sound, volume: 40 } }));
    expect(calls).toContain('vol:40:false');
    off();
    expect(calls.at(-1)).toBe('sound:null');
  });
});
