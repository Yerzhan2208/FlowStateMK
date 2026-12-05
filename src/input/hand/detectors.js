/**
 * Gesture classifiers (pure state machines). Each takes one frame at a time
 * (or null when no hand is visible) and says what it recognised.
 */
import { isOpenPalm, isFist, handSize, dist, wristNorm } from './landmarks.js';
import { volumeFromRise, riseCm } from './gogo.js';

/**
 * Open palm: all five fingers extended, held still for holdMs, then a
 * cooldown. The hand must close or leave before it can fire again, so
 * holding the palm up does not toggle pause on and off.
 */
export function createOpenPalm({ holdMs = 1000, getHoldMs = () => holdMs, cooldownMs = 1500, maxMoveRatio = 0.25 } = {}) {
  let holdStart = null;
  let anchor = null;
  let armed = true;
  let cooldownUntil = 0;

  function update(frame) {
    const t = frame?.t ?? 0;
    if (!frame || !isOpenPalm(frame.kp)) {
      holdStart = null;
      armed = true;
      return { progress: 0, fired: false };
    }
    if (!armed || t < cooldownUntil) return { progress: 0, fired: false };

    const wrist = frame.kp.wrist;
    if (holdStart == null || dist(wrist, anchor) > maxMoveRatio * handSize(frame.kp)) {
      holdStart = t;
      anchor = wrist;
      return { progress: 0, fired: false };
    }
    const progress = Math.min(1, (t - holdStart) / getHoldMs());
    if (progress >= 1) {
      holdStart = null;
      armed = false;
      cooldownUntil = t + cooldownMs;
      return { progress: 1, fired: true };
    }
    return { progress, fired: false };
  }

  function reset() {
    holdStart = null;
  }

  return { update, reset };
}

/**
 * Horizontal swipe (report 5.2): the wrist moves sideways by at least
 * minDistanceH hand sizes (h = wrist -> middle knuckle) within windowMs,
 * while its vertical movement stays below maxDyH hand sizes. Measuring in
 * hand sizes makes the same swipe count at 40 cm or 90 cm from the camera.
 * Either direction.
 */
export function createSwipe({ windowMs = 350, minDistanceH = 2.5, maxDyH = 1, cooldownMs = 1500 } = {}) {
  let history = [];
  let cooldownUntil = 0;

  // Last measurement, for the debug panel: sideways and vertical travel in hand sizes.
  let last = { dxH: 0, dyH: 0 };

  function update(frame) {
    // A fast hand is often missed for a frame (motion blur): keep the history;
    // old points fall out of the time window on the next frame anyway.
    if (!frame) return { fired: false };
    const { t } = frame;
    const { x, y } = frame.kp.wrist;
    history.push({ t, x, y, size: handSize(frame.kp) });
    history = history.filter((p) => t - p.t <= windowMs);
    if (history.length < 2) return { fired: false };

    const first = history[0];
    const size = history.reduce((sum, p) => sum + p.size, 0) / history.length;
    if (size <= 0) return { fired: false };
    const dx = (x - first.x) / size;
    // Net vertical change: a natural swipe arcs, but ends at about the same height.
    const dy = Math.abs(y - first.y) / size;
    last = { dxH: dx, dyH: dy };
    if (t < cooldownUntil) return { fired: false };
    if (Math.abs(dx) >= minDistanceH && dy <= maxDyH) {
      history = [];
      cooldownUntil = t + cooldownMs;
      return { fired: true, direction: dx > 0 ? 'right' : 'left' };
    }
    return { fired: false };
  }

  function reset() {
    history = [];
  }

  return {
    update,
    reset,
    get last() {
      return last;
    },
  };
}

/**
 * Wrist-height volume (report 4.10). An open hand raised in the side zone
 * of the frame for armMs starts it; then the wrist's rise in cm (measured
 * with the hand as a ruler) maps to volume through the Go-Go function.
 * A closed fist held for fistLockMs locks the level and ends it, as does
 * losing the hand for lostMs. The hand must leave the side zone before it
 * can start again.
 *
 * update() returns { phase: 'idle'|'arming'|'active'|'locked', value?, started?, ended? }
 */
export function createWristVolume({
  sideZone = 0.25,
  armMs = 300,
  fistLockMs = 300,
  lostMs = 1000,
  handRefCm = 9,
  linearLimitCm = 10,
  maxWristY = 0.85,
  getVolume = () => 50,
} = {}) {
  let phase = 'idle';
  let armStart = null;
  let start = null; // { y, refPx, volume }
  let fistSince = null;
  let lostSince = null;
  let mustLeave = false;
  let value = null;

  const inSide = (frame) => {
    const p = wristNorm(frame);
    return (p.x < sideZone || p.x > 1 - sideZone) && p.y < maxWristY;
  };

  function finish(t, reason) {
    phase = 'idle';
    armStart = null;
    start = null;
    fistSince = null;
    lostSince = null;
    mustLeave = true;
    return { phase: 'locked', value, ended: reason, t };
  }

  /** `now` is needed when frame is null (no hand), to time how long it has been lost. */
  function update(frame, now = frame?.t ?? 0) {
    const t = frame?.t ?? now;

    if (phase === 'active') {
      if (!frame) {
        lostSince ??= t;
        return t - lostSince > lostMs ? finish(t, 'lost') : { phase, value };
      }
      lostSince = null;
      if (isFist(frame.kp)) {
        fistSince ??= t;
        if (t - fistSince >= fistLockMs) return finish(t, 'fist');
        return { phase, value };
      }
      fistSince = null;
      const r = riseCm(start.y, frame.kp.wrist.y, start.refPx, handRefCm);
      value = volumeFromRise(start.volume, r, linearLimitCm);
      return { phase, value, riseCm: r };
    }

    if (!frame) {
      armStart = null;
      phase = 'idle';
      mustLeave = false;
      return { phase };
    }
    if (mustLeave) {
      if (!inSide(frame)) mustLeave = false;
      return { phase: 'idle' };
    }
    if (inSide(frame) && isOpenPalm(frame.kp)) {
      armStart ??= t;
      if (t - armStart >= armMs) {
        phase = 'active';
        start = { y: frame.kp.wrist.y, refPx: handSize(frame.kp), volume: getVolume() };
        value = start.volume;
        return { phase, value, started: true };
      }
      phase = 'arming';
      return { phase, progress: (t - armStart) / armMs };
    }
    armStart = null;
    phase = 'idle';
    return { phase };
  }

  return { update, get phase() { return phase; } };
}
