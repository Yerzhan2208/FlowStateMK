/**
 * Turns hand frames into commands on the bus (source: 'gesture').
 *
 *   open palm held 1 s  -> togglePause (hold time: view.palmHoldMs)
 *   horizontal swipe    -> switchToBreak (focus) / switchToFocus (break)
 *   wrist height        -> setVolume, with the volume overlay open
 *
 * While the volume gesture is arming or active, palm and swipe are
 * suspended so one movement cannot trigger two commands. After any accepted
 * gesture, palm and swipe both wait config.gestures.cooldownMs (report 5.2).
 * Landmarks are smoothed with a moving average before classification.
 *
 * UI feedback lives in state.gesture: { palm: 0..1, volume: null | { value, phase }, last }
 * and state.status.hand ('idle' camera on / 'found' hand seen / 'tracking' volume).
 */
import { createOpenPalm, createSwipe, createWristVolume } from './detectors.js';
import { config } from '../../config.js';
import { isOpenPalm, isFist, handSize, wristNorm, fingerExtended, thumbExtended, FINGERS, createSmoother } from './landmarks.js';

const SWIPE_BLOCKS_VOLUME_MS = 1000;

export function createGestureController({ bus, store }) {
  const g = config.gestures;
  // The user can change the hold time in the tutorial (report Table 7).
  const palm = createOpenPalm({ ...g.openPalm, getHoldMs: () => store.getState().view.palmHoldMs ?? g.openPalm.holdMs });
  const swipe = createSwipe(g.swipe);
  const volume = createWristVolume({ ...g.wristVolume, getVolume: () => store.getState().sound.volume });
  const smooth = createSmoother(g.smoothing);
  const listeners = new Set();
  let lastHand = null;
  let lastRaw = null;
  let volumeBlockedUntil = 0;
  let gestureCooldownUntil = 0;
  // Per-frame snapshot for the gesture debug panel (not part of app state: no re-renders).
  let debug = { frames: 0 };

  const emit = (event) => listeners.forEach((fn) => fn(event));

  function setGesture(partial) {
    store.setState((s) => ({ gesture: { ...s.gesture, ...partial } }));
  }

  function setHand(value) {
    if (store.getState().status.hand !== value) store.setState((s) => ({ status: { ...s.status, hand: value } }));
  }

  /** Feed one frame (or null when no hand is visible). `t` is the frame time. */
  function onFrame(rawFrame, t = rawFrame?.t ?? Date.now()) {
    const frame = smooth(rawFrame);
    const rejected = frame ? rejectReason(frame) : null;
    const usable = frame && !rejected ? frame : null;
    // Swipe reads the raw frame: the moving average lags behind a fast hand.
    const usableRaw = usable ? rawFrame : null;

    // A swipe often ends with the hand resting at the side: don't let that open the volume overlay.
    const v = volume.update(t < volumeBlockedUntil && volume.phase !== 'active' ? null : usable, t);
    if (v.started) emit({ type: 'volumeStart', t });
    if (v.phase === 'active' && v.value != null) {
      if (v.value !== store.getState().sound.volume) bus.dispatch('setVolume', { value: v.value }, { source: 'gesture' });
      emit({ type: 'volume', value: v.value, t });
    }
    if (v.ended) emit({ type: 'volumeLocked', value: v.value, reason: v.ended, t });

    const volumeBusy = v.phase === 'active' || v.phase === 'arming';
    let palmProgress = 0;
    if (volumeBusy) {
      palm.reset();
      swipe.reset();
    } else if (t < gestureCooldownUntil) {
      // Cooldown: drop the hold and the swipe history (the palm stays disarmed
      // until the hand closes, so a palm held through the cooldown won't re-fire).
      palm.reset();
      swipe.reset();
    } else {
      const p = palm.update(usable);
      palmProgress = p.progress;
      if (p.fired) {
        gestureCooldownUntil = t + g.cooldownMs;
        swipe.reset();
        emit({ type: 'palm', t });
        if (bus.isEnabled('togglePause')) bus.dispatch('togglePause', {}, { source: 'gesture' });
      }
      const s = p.fired ? { fired: false } : swipe.update(usableRaw);
      if (s.fired) {
        gestureCooldownUntil = t + g.cooldownMs;
        palm.reset();
        volumeBlockedUntil = t + SWIPE_BLOCKS_VOLUME_MS;
        emit({ type: 'swipe', direction: s.direction, t });
        const phase = store.getState().timer.phase;
        const cmd = phase === 'break' ? 'switchToFocus' : 'switchToBreak';
        if (bus.isEnabled(cmd)) bus.dispatch(cmd, {}, { source: 'gesture' });
      }
    }

    // Feedback state: only write when something visible changed.
    const gs = store.getState().gesture;
    const volState = v.phase === 'active' ? { value: v.value, phase: 'active' } : null;
    const roundedPalm = Math.round(palmProgress * 50) / 50;
    if (gs.palm !== roundedPalm || JSON.stringify(gs.volume) !== JSON.stringify(volState)) {
      setGesture({ palm: roundedPalm, volume: volState });
    }
    setHand(v.phase === 'active' ? 'tracking' : usable ? 'found' : 'idle');
    lastHand = usable;
    lastRaw = frame ?? null;
    debug = snapshot(frame, rejected, v, palmProgress, volumeBusy, t, debug.frames + 1);
  }

  function snapshot(frame, rejected, v, palmProgress, volumeBusy, t, frames) {
    const base = { t, frames, swipe: swipe.last, volume: { phase: v.phase, value: v.value ?? null, riseCm: v.riseCm ?? null }, palm: palmProgress, volumeBusy };
    if (!frame) return { ...base, hand: false };
    const kp = frame.kp;
    return {
      ...base,
      hand: true,
      rejected,
      score: frame.score,
      side: frame.side ?? null,
      size: handSize(kp),
      wrist: wristNorm(frame),
      fingers: { thumb: thumbExtended(kp), ...Object.fromEntries(FINGERS.map((f) => [f.split('_')[0], fingerExtended(kp, f)])) },
      open: isOpenPalm(kp),
      fist: isFist(kp),
    };
  }

  /** Ignore hands that are tiny (far away, or on the desk) or at the very bottom (typing). Returns why, or null. */
  function rejectReason(frame) {
    if (handSize(frame.kp) < g.minHandSizePx) return 'too small / far';
    if (frame.kp.wrist.y / frame.h >= 0.95) return 'too low (typing zone)';
    return null;
  }

  return {
    onFrame,
    onGesture(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get lastHand() {
      return lastHand;
    },
    /** Latest frame even if rejected (debug panel draws it in a different colour). */
    get lastRaw() {
      return lastRaw;
    },
    get debug() {
      return debug;
    },
  };
}
