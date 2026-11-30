/**
 * Turns hand frames into commands on the bus (source: 'gesture').
 *
 *   open palm held 1 s  -> togglePause
 *   horizontal swipe    -> switchToBreak (focus) / switchToFocus (break)
 *   wrist height        -> setVolume, with the volume overlay open
 *
 * While the volume gesture is arming or active, palm and swipe are
 * suspended so one movement cannot trigger two commands.
 *
 * UI feedback lives in state.gesture: { palm: 0..1, volume: null | { value, phase }, last }
 * and state.status.hand ('idle' camera on / 'found' hand seen / 'tracking' volume).
 */
import { createOpenPalm, createSwipe, createWristVolume } from './detectors.js';
import { config } from '../../config.js';

const SWIPE_BLOCKS_VOLUME_MS = 1000;

export function createGestureController({ bus, store }) {
  const g = config.gestures;
  const palm = createOpenPalm(g.openPalm);
  const swipe = createSwipe(g.swipe);
  const volume = createWristVolume({ ...g.wristVolume, getVolume: () => store.getState().sound.volume });
  const listeners = new Set();
  let lastHand = null;
  let volumeBlockedUntil = 0;

  const emit = (event) => listeners.forEach((fn) => fn(event));

  function setGesture(partial) {
    store.setState((s) => ({ gesture: { ...s.gesture, ...partial } }));
  }

  function setHand(value) {
    if (store.getState().status.hand !== value) store.setState((s) => ({ status: { ...s.status, hand: value } }));
  }

  /** Feed one frame (or null when no hand is visible). `t` is the frame time. */
  function onFrame(frame, t = frame?.t ?? Date.now()) {
    const usable = frame && isUsable(frame) ? frame : null;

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
    } else {
      const p = palm.update(usable);
      palmProgress = p.progress;
      if (p.fired) {
        emit({ type: 'palm', t });
        if (bus.isEnabled('togglePause')) bus.dispatch('togglePause', {}, { source: 'gesture' });
      }
      const s = swipe.update(usable);
      if (s.fired) {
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
  }

  /** Ignore hands that are tiny (far away, or on the desk) or at the very bottom (typing). */
  function isUsable(frame) {
    const size = Math.hypot(frame.kp.wrist.x - frame.kp.middle_finger_mcp.x, frame.kp.wrist.y - frame.kp.middle_finger_mcp.y);
    if (size < g.minHandSizePx) return false;
    return frame.kp.wrist.y / frame.h < 0.95;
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
  };
}
