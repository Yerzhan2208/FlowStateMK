import { describe, it, expect } from 'vitest';
import { gogo, volumeFromRise, riseCm } from '../src/input/hand/gogo.js';
import { isOpenPalm, isFist, handSize } from '../src/input/hand/landmarks.js';
import { createOpenPalm, createSwipe, createWristVolume } from '../src/input/hand/detectors.js';
import { createGestureController } from '../src/input/hand/gestureController.js';
import { createStore, initialState } from '../src/core/store.js';
import { createCommandBus } from '../src/core/commands.js';
import { registerTimerCommands } from '../src/core/timerCommands.js';
import { registerAppCommands } from '../src/core/appCommands.js';
import { startSessionState } from '../src/core/session.js';
import { hand, sequence, seeded } from '../src/input/hand/handShape.js';

describe('Go-Go mapping (report 4.10)', () => {
  it('is linear (V = 2R) up to 10 cm', () => {
    expect(gogo(0)).toBe(0);
    expect(gogo(5)).toBe(10);
    expect(gogo(10)).toBe(20);
  });
  it('speeds up past 10 cm and reaches 100 at 20 cm', () => {
    expect(gogo(15)).toBeCloseTo(20 + 10 + 0.6 * 25);
    expect(gogo(20)).toBeCloseTo(100);
  });
  it('is monotonic', () => {
    let prev = -1;
    for (let r = 0; r <= 25; r += 0.5) {
      expect(gogo(r)).toBeGreaterThan(prev);
      prev = gogo(r);
    }
  });
  it('moves from the starting volume and clamps to 0–100', () => {
    expect(volumeFromRise(62, 0)).toBe(62);
    expect(volumeFromRise(62, 5)).toBe(72);
    expect(volumeFromRise(62, -5)).toBe(52);
    expect(volumeFromRise(62, 20)).toBe(100);
    expect(volumeFromRise(10, -20)).toBe(0);
  });
  it('measures rise in cm using the hand as a ruler', () => {
    expect(riseCm(300, 220, 80, 9)).toBeCloseTo(9); // rose by one hand length
    expect(riseCm(300, 340, 80, 9)).toBeCloseTo(-4.5);
  });
});

describe('pose classification', () => {
  it('open hand: all five extended', () => {
    const f = hand({ pose: 'open' });
    expect(isOpenPalm(f.kp)).toBe(true);
    expect(isFist(f.kp)).toBe(false);
    expect(handSize(f.kp)).toBeCloseTo(80);
  });
  it('fist: no finger extended', () => {
    const f = hand({ pose: 'fist' });
    expect(isOpenPalm(f.kp)).toBe(false);
    expect(isFist(f.kp)).toBe(true);
  });
  it('survives small landmark noise', () => {
    const rand = seeded();
    for (let i = 0; i < 50; i++) {
      expect(isOpenPalm(hand({ pose: 'open', jitter: 3, rand }).kp)).toBe(true);
      expect(isFist(hand({ pose: 'fist', jitter: 3, rand }).kp)).toBe(true);
    }
  });
});

describe('open palm held 1 s', () => {
  it('fills over 1 s, fires once, then needs the hand to close first', () => {
    const d = createOpenPalm();
    const results = sequence({ t1: 3000 }).map((f) => d.update(f));
    const fired = results.filter((r) => r.fired);
    expect(fired.length).toBe(1);
    const firedIndex = results.findIndex((r) => r.fired);
    expect(firedIndex * 33).toBeGreaterThanOrEqual(1000);
    expect(firedIndex * 33).toBeLessThan(1100);
    expect(results[15].progress).toBeGreaterThan(0.4);
    expect(results[15].progress).toBeLessThan(0.6);
  });

  it('can fire again after closing the hand and the 1.5 s cooldown', () => {
    const d = createOpenPalm();
    const frames = [
      ...sequence({ t0: 0, t1: 1100 }),
      ...sequence({ t0: 1133, t1: 1400, pose: 'fist' }),
      ...sequence({ t0: 1433, t1: 4000 }),
    ];
    expect(frames.map((f) => d.update(f)).filter((r) => r.fired).length).toBe(2);
  });

  it('does not fire while the hand moves', () => {
    const d = createOpenPalm();
    const frames = sequence({ t1: 2000, from: { x: 150, y: 300 }, to: { x: 500, y: 300 } });
    expect(frames.some((f) => d.update(f).fired)).toBe(false);
  });

  it('does not fire for a fist or no hand', () => {
    const d = createOpenPalm();
    expect(sequence({ t1: 2000, pose: 'fist' }).some((f) => d.update(f).fired)).toBe(false);
    expect(d.update(null).progress).toBe(0);
  });
});

describe('swipe', () => {
  it('fires for a fast horizontal move, either direction', () => {
    for (const [from, to, dir] of [[150, 500, 'right'], [500, 150, 'left']]) {
      const d = createSwipe();
      const res = sequence({ t1: 250, from: { x: from, y: 250 }, to: { x: to, y: 260 } }).map((f) => d.update(f));
      const hit = res.find((r) => r.fired);
      expect(hit?.direction).toBe(dir);
      expect(res.filter((r) => r.fired).length).toBe(1);
    }
  });
  it('ignores slow moves and vertical moves', () => {
    const slow = createSwipe();
    expect(sequence({ t1: 2000, from: { x: 150, y: 250 }, to: { x: 500, y: 250 } }).some((f) => slow.update(f).fired)).toBe(false);
    const vertical = createSwipe();
    expect(sequence({ t1: 250, from: { x: 300, y: 50 }, to: { x: 340, y: 400 } }).some((f) => vertical.update(f).fired)).toBe(false);
  });
});

describe('wrist-height volume', () => {
  const side = { x: 560, y: 300 }; // right side zone

  it('opens after the hand is held at the side, follows the wrist, locks on a fist', () => {
    const d = createWristVolume({ getVolume: () => 62 });
    let out;
    for (const f of sequence({ t1: 400, from: side })) out = d.update(f);
    expect(out.phase).toBe('active');
    expect(out.value).toBe(62);

    // raise the wrist by one hand length (80 px = 9 cm): 62 + 18 = 80
    for (const f of sequence({ t0: 433, t1: 900, from: side, to: { x: 560, y: 220 } })) out = d.update(f);
    expect(out.value).toBe(80);

    const results = sequence({ t0: 933, t1: 1400, from: { x: 560, y: 220 }, pose: 'fist' }).map((f) => d.update(f));
    out = results.find((r) => r.ended);
    expect(out.phase).toBe('locked');
    expect(out.ended).toBe('fist');
    expect(out.value).toBe(80);
  });

  it('does not start in the middle of the frame', () => {
    const d = createWristVolume();
    expect(sequence({ t1: 1000 }).map((f) => d.update(f)).every((r) => r.phase === 'idle')).toBe(true);
  });

  it('ends when the hand is lost for 1 s, and needs the hand to leave the side before restarting', () => {
    const d = createWristVolume({ getVolume: () => 50 });
    for (const f of sequence({ t1: 400, from: side })) d.update(f);
    expect(d.phase).toBe('active');
    expect(d.update(null, 900).phase).toBe('active');
    expect(d.update(null, 1500).phase).toBe('active');
    expect(d.update(null, 2000).ended).toBe('lost');
    // back at the side straight away: stays idle until the hand leaves the zone
    expect(sequence({ t0: 2100, t1: 2700, from: side }).map((f) => d.update(f)).every((r) => r.phase === 'idle')).toBe(true);
  });
});

describe('gesture controller -> command bus', () => {
  function setup() {
    const store = createStore(initialState(0));
    let now = 0;
    const bus = createCommandBus(store, { now: () => now });
    registerTimerCommands(bus);
    registerAppCommands(bus);
    store.setState((s) => startSessionState(s, { ...s.draft, task: 'X' }, 0));
    const ctrl = createGestureController({ bus, store });
    const sources = [];
    bus.onDispatch((e) => sources.push(`${e.name}:${e.source}`));
    const feed = (frames) => frames.forEach((f) => {
      now = f.t;
      ctrl.onFrame(f, f.t);
    });
    return { store, ctrl, sources, feed };
  }

  it('palm held 1 s pauses, with the hold ring progress in state', () => {
    const { store, sources, feed } = setup();
    feed(sequence({ t1: 500 }));
    expect(store.getState().gesture.palm).toBeGreaterThan(0.4);
    feed(sequence({ t0: 533, t1: 1100 }));
    expect(store.getState().timer.paused).toBe(true);
    expect(sources).toContain('togglePause:gesture');
    expect(store.getState().status.hand).toBe('found');
  });

  it('a swipe switches to break, and in break back to focus', () => {
    const { store, feed } = setup();
    feed(sequence({ t1: 250, from: { x: 150, y: 250 }, to: { x: 500, y: 250 } }));
    expect(store.getState().timer.phase).toBe('break');
    feed([null].map(() => null).filter(Boolean)); // no-op
    feed(sequence({ t0: 2000, t1: 2250, from: { x: 500, y: 250 }, to: { x: 150, y: 250 } }));
    expect(store.getState().timer.phase).toBe('focus');
  });

  it('wrist height sets the volume and shows the overlay state; palm is suspended meanwhile', () => {
    const { store, sources, feed } = setup();
    feed(sequence({ t1: 1500, from: { x: 560, y: 300 }, to: { x: 560, y: 220 } }));
    expect(store.getState().gesture.volume).toMatchObject({ phase: 'active' });
    expect(store.getState().status.hand).toBe('tracking');
    expect(store.getState().sound.volume).toBeGreaterThan(62);
    expect(sources.some((s) => s === 'setVolume:gesture')).toBe(true);
    expect(store.getState().timer.paused).toBe(false); // the open hand at the side did not pause
  });

  it('tiny or bottom-of-frame hands (typing) are ignored', () => {
    const { store, feed } = setup();
    feed(sequence({ t1: 2000, size: 25 }));
    feed(sequence({ t0: 2033, t1: 4000, from: { x: 320, y: 470 } }));
    expect(store.getState().timer.paused).toBe(false);
    expect(store.getState().status.hand).toBe('idle');
  });
});
