/**
 * Recognition details from the final report, section 5.2: landmark smoothing,
 * swipe measured in hand sizes, one cooldown after any gesture, and the
 * choice of tracking hand.
 */
import { describe, it, expect } from 'vitest';
import { createSmoother, pickHand, handSide } from '../src/input/hand/landmarks.js';
import { createSwipe } from '../src/input/hand/detectors.js';
import { createGestureController } from '../src/input/hand/gestureController.js';
import { createStore, initialState } from '../src/core/store.js';
import { createCommandBus } from '../src/core/commands.js';
import { registerTimerCommands } from '../src/core/timerCommands.js';
import { registerAppCommands } from '../src/core/appCommands.js';
import { startSessionState } from '../src/core/session.js';
import { prefsFrom } from '../src/core/persistence.js';
import { hand, sequence } from '../src/input/hand/handShape.js';

describe('landmark smoothing (moving average)', () => {
  it('moves part of the way towards each new frame', () => {
    const smooth = createSmoother({ alpha: 0.5 });
    smooth(hand({ x: 100, t: 0 }));
    const out = smooth(hand({ x: 200, t: 33 }));
    expect(out.kp.wrist.x).toBeCloseTo(150);
  });
  it('reduces jitter around a still hand', () => {
    const smooth = createSmoother({ alpha: 0.5 });
    const xs = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => smooth(hand({ x: 300 + (i % 2 ? 10 : -10), t: i * 33 })).kp.wrist.x);
    const spread = Math.max(...xs.slice(3)) - Math.min(...xs.slice(3));
    expect(spread).toBeLessThan(20);
  });
  it('starts again after the hand was lost or after a gap', () => {
    const smooth = createSmoother({ alpha: 0.5, resetAfterMs: 200 });
    smooth(hand({ x: 100, t: 0 }));
    smooth(null);
    expect(smooth(hand({ x: 400, t: 33 })).kp.wrist.x).toBe(400);
    expect(smooth(hand({ x: 100, t: 1000 })).kp.wrist.x).toBe(100);
  });
});

describe('swipe in hand sizes', () => {
  const fires = (opts) => {
    const d = createSwipe();
    return sequence({ t1: 250, ...opts }).some((f) => d.update(f).fired);
  };
  it('the same swipe counts near and far from the camera', () => {
    // 3 hand sizes sideways in both cases.
    expect(fires({ size: 100, from: { x: 150, y: 250 }, to: { x: 450, y: 250 } })).toBe(true);
    expect(fires({ size: 45, from: { x: 250, y: 250 }, to: { x: 385, y: 250 } })).toBe(true);
  });
  it('needs about 2 hand sizes (config.gestures.swipe.minDistanceH)', () => {
    expect(fires({ size: 100, from: { x: 150, y: 250 }, to: { x: 300, y: 250 } })).toBe(false); // 1.5 h
  });
  it('rejects a move that drifts more than one hand size vertically', () => {
    expect(fires({ size: 80, from: { x: 100, y: 150 }, to: { x: 400, y: 260 } })).toBe(false);
  });
});

describe('tracking hand', () => {
  const left = { handedness: 'Left', confidence: 0.95, keypoints: [] };
  const right = { handedness: 'Right', confidence: 0.8, keypoints: [] };
  it('either: the most confident hand', () => {
    expect(pickHand([right, left], 'either')).toBe(left);
  });
  it('right or left: only that hand, never the other', () => {
    expect(pickHand([right, left], 'right')).toBe(right);
    expect(pickHand([left], 'right')).toBe(null);
  });
  it('the label can be flipped in the config if ml5 reports it mirrored', () => {
    expect(handSide('Left')).toBe('left');
    expect(handSide('Left', true)).toBe('right');
    expect(pickHand([right, left], 'right', true)).toBe(left);
  });
  it('setTrackingHand is stored with the preferences', () => {
    const store = createStore(initialState());
    const bus = createCommandBus(store);
    registerAppCommands(bus);
    expect(store.getState().view.hand).toBe('either');
    bus.dispatch('setTrackingHand', { hand: 'left' });
    expect(store.getState().view.hand).toBe('left');
    bus.dispatch('setTrackingHand', { hand: 'both' });
    expect(store.getState().view.hand).toBe('left');
    expect(prefsFrom(store.getState()).view.hand).toBe('left');
  });
});

describe('one cooldown after any gesture', () => {
  function setup() {
    const store = createStore(initialState());
    const bus = createCommandBus(store);
    registerTimerCommands(bus);
    registerAppCommands(bus);
    store.setState(startSessionState(store.getState(), { task: 't', sprintMin: 25, sprints: 2, soundId: 'brown' }, 0));
    const ctrl = createGestureController({ bus, store });
    const feed = (frames) => frames.forEach((f) => ctrl.onFrame(f, f?.t));
    return { store, feed };
  }

  it('a swipe straight after a palm pause is ignored', () => {
    const { store, feed } = setup();
    feed(sequence({ t1: 1100 }));
    expect(store.getState().timer.paused).toBe(true);
    feed(sequence({ t0: 1133, t1: 1400, from: { x: 150, y: 300 }, to: { x: 500, y: 300 } }));
    expect(store.getState().timer.phase).toBe('focus');
  });

  it('works again once the 1.5 s cooldown is over', () => {
    const { store, feed } = setup();
    feed(sequence({ t1: 1100 }));
    feed(sequence({ t0: 2800, t1: 3050, from: { x: 150, y: 300 }, to: { x: 500, y: 300 } }));
    expect(store.getState().timer.phase).toBe('break');
  });
});

describe('swipe with real-camera behaviour', () => {
  it('still fires when the fast hand is missed for a frame or two (motion blur)', () => {
    const d = createSwipe();
    const frames = sequence({ t1: 300, size: 80, from: { x: 150, y: 250 }, to: { x: 450, y: 250 } });
    const withGaps = frames.map((f, i) => (i === 3 || i === 5 ? null : f));
    expect(withGaps.some((f) => d.update(f).fired)).toBe(true);
  });
  it('counts a natural arc that ends at about the same height', () => {
    const d = createSwipe();
    const frames = sequence({ t1: 300, size: 80, from: { x: 150, y: 250 }, to: { x: 450, y: 250 } }).map((f, i, all) => {
      const k = i / (all.length - 1);
      const lift = Math.sin(Math.PI * k) * 120; // rises 1.5 h mid-swipe
      return { ...f, kp: Object.fromEntries(Object.entries(f.kp).map(([n, p]) => [n, { x: p.x, y: p.y - lift }])) };
    });
    expect(frames.some((f) => d.update(f).fired)).toBe(true);
  });
});
