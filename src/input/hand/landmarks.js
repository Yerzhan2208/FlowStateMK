/**
 * Hand landmark helpers (pure). A frame is
 *   { t, w, h, kp: { wrist: {x, y}, thumb_tip: {x, y}, ... }, score }
 * in video pixels, already mirrored (ml5 handPose with flipped: true), so
 * x grows to the user's right.
 */

export const FINGERS = ['index_finger', 'middle_finger', 'ring_finger', 'pinky_finger'];

/** Lines to draw between keypoints (21-point hand model). */
export const CONNECTIONS = [
  ['wrist', 'thumb_cmc'], ['thumb_cmc', 'thumb_mcp'], ['thumb_mcp', 'thumb_ip'], ['thumb_ip', 'thumb_tip'],
  ['wrist', 'index_finger_mcp'], ['index_finger_mcp', 'index_finger_pip'], ['index_finger_pip', 'index_finger_dip'], ['index_finger_dip', 'index_finger_tip'],
  ['index_finger_mcp', 'middle_finger_mcp'], ['middle_finger_mcp', 'middle_finger_pip'], ['middle_finger_pip', 'middle_finger_dip'], ['middle_finger_dip', 'middle_finger_tip'],
  ['middle_finger_mcp', 'ring_finger_mcp'], ['ring_finger_mcp', 'ring_finger_pip'], ['ring_finger_pip', 'ring_finger_dip'], ['ring_finger_dip', 'ring_finger_tip'],
  ['ring_finger_mcp', 'pinky_finger_mcp'], ['wrist', 'pinky_finger_mcp'], ['pinky_finger_mcp', 'pinky_finger_pip'], ['pinky_finger_pip', 'pinky_finger_dip'], ['pinky_finger_dip', 'pinky_finger_tip'],
];

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Reference length: wrist -> middle-finger knuckle (CLAUDE.md, wrist-height volume). */
export function handSize(kp) {
  return dist(kp.wrist, kp.middle_finger_mcp);
}

/** A finger is extended when its tip is clearly farther from the wrist than its middle joint. */
export function fingerExtended(kp, finger, ratio = 1.1) {
  return dist(kp[`${finger}_tip`], kp.wrist) > dist(kp[`${finger}_pip`], kp.wrist) * ratio;
}

/** The thumb is extended when its tip is away from the index knuckle. */
export function thumbExtended(kp, ratio = 1.1) {
  return dist(kp.thumb_tip, kp.index_finger_mcp) > dist(kp.thumb_ip, kp.index_finger_mcp) * ratio;
}

export function isOpenPalm(kp) {
  return thumbExtended(kp) && FINGERS.every((f) => fingerExtended(kp, f));
}

/** Closed hand: none of the four fingers extended (the thumb may rest anywhere). */
export function isFist(kp) {
  return FINGERS.every((f) => !fingerExtended(kp, f, 1.0));
}

/** Wrist in 0..1 frame coordinates. */
export function wristNorm(frame) {
  return { x: frame.kp.wrist.x / frame.w, y: frame.kp.wrist.y / frame.h };
}

/** Convert an ml5 handPose result to a frame (null when there is no usable hand). */
export function toFrame(hand, video, t, minScore = 0.6) {
  if (!hand || (hand.confidence ?? 1) < minScore) return null;
  const kp = {};
  for (const k of hand.keypoints) kp[k.name] = { x: k.x, y: k.y };
  if (!kp.wrist || !kp.middle_finger_mcp) return null;
  return {
    t,
    w: video.videoWidth || video.width,
    h: video.videoHeight || video.height,
    kp,
    score: hand.confidence ?? 1,
    side: handSide(hand.handedness),
  };
}

/**
 * Which of the user's hands this is: 'right' | 'left' | null.
 * ml5 reports MediaPipe's label; config.gestures.handednessSwapped flips it
 * if the label turns out to be mirrored (check it in the debug panel, ` key).
 */
export function handSide(label, swapped = false) {
  const l = String(label ?? '').toLowerCase();
  if (l !== 'left' && l !== 'right') return null;
  if (!swapped) return l;
  return l === 'left' ? 'right' : 'left';
}

/**
 * Pick the hand to track (report 5.2: right, left or either, chosen in the
 * tutorial). Hands of the other side are ignored; with 'either' the most
 * confident hand wins.
 */
export function pickHand(hands, preferred = 'either', swapped = false) {
  const list = (hands ?? []).filter(Boolean);
  const wanted = preferred === 'either' ? list : list.filter((h) => handSide(h.handedness, swapped) === preferred);
  return wanted.reduce((best, h) => (!best || (h.confidence ?? 0) > (best.confidence ?? 0) ? h : best), null);
}

/**
 * Exponential moving average over each landmark (report 5.2, step 1), to
 * reduce jitter. alpha is the weight of the new frame. The average restarts
 * when the hand was lost or frames are more than resetAfterMs apart, so an
 * old position never drags a new hand across the frame.
 */
export function createSmoother({ alpha = 0.5, resetAfterMs = 200 } = {}) {
  let prev = null;
  return function smooth(frame) {
    if (!frame) {
      prev = null;
      return null;
    }
    if (!prev || frame.t - prev.t > resetAfterMs || frame.side !== prev.side) {
      prev = frame;
      return frame;
    }
    const kp = {};
    for (const [name, p] of Object.entries(frame.kp)) {
      const q = prev.kp[name];
      kp[name] = q ? { x: q.x + alpha * (p.x - q.x), y: q.y + alpha * (p.y - q.y) } : p;
    }
    prev = { ...frame, kp };
    return prev;
  };
}
