/**
 * Synthetic hand landmarks (21 keypoints, ml5 names): the dotted target
 * pose in the tutorial, and test frames for the classifiers.
 *
 * These stand in until real frames are recorded on /debug.html (Record
 * button). Real recordings saved as tests/fixtures/landmarks/*.json are
 * picked up by tests/gestures.fixtures.test.js automatically.
 *
 * pose: 'open' | 'fist'. (x, y) is the wrist in pixels; size is the
 * wrist -> middle knuckle length in pixels. The hand points up.
 */
const W = 640;
const H = 480;

const FINGERS = {
  index_finger: { angle: -15, mcp: 0.92 },
  middle_finger: { angle: 0, mcp: 1.0 },
  ring_finger: { angle: 14, mcp: 0.92 },
  pinky_finger: { angle: 28, mcp: 0.8 },
};

function at(wx, wy, angleDeg, d) {
  const a = (angleDeg * Math.PI) / 180;
  return { x: wx + d * Math.sin(a), y: wy - d * Math.cos(a) };
}

export function hand({ x = 320, y = 300, size = 80, pose = 'open', t = 0, jitter = 0, rand = Math.random } = {}) {
  const kp = { wrist: { x, y } };
  const s = size;
  // thumb
  kp.thumb_cmc = at(x, y, -40, 0.35 * s);
  kp.thumb_mcp = at(x, y, -48, 0.65 * s);
  if (pose === 'open') {
    kp.thumb_ip = at(x, y, -55, 0.95 * s);
    kp.thumb_tip = at(x, y, -58, 1.25 * s);
  } else {
    kp.thumb_ip = at(x, y, -35, 0.85 * s);
    kp.thumb_tip = at(x, y, -12, 0.85 * s); // tucked across the index knuckle
  }
  for (const [name, f] of Object.entries(FINGERS)) {
    const mcpD = f.mcp * s;
    kp[`${name}_mcp`] = at(x, y, f.angle, mcpD);
    if (pose === 'open') {
      kp[`${name}_pip`] = at(x, y, f.angle, mcpD + 0.45 * s);
      kp[`${name}_dip`] = at(x, y, f.angle, mcpD + 0.7 * s);
      kp[`${name}_tip`] = at(x, y, f.angle, mcpD + 0.9 * s);
    } else {
      kp[`${name}_pip`] = at(x, y, f.angle, mcpD + 0.3 * s);
      kp[`${name}_dip`] = at(x, y, f.angle, mcpD + 0.05 * s);
      kp[`${name}_tip`] = at(x, y, f.angle, mcpD - 0.3 * s);
    }
  }
  if (jitter) {
    for (const p of Object.values(kp)) {
      p.x += (rand() * 2 - 1) * jitter;
      p.y += (rand() * 2 - 1) * jitter;
    }
  }
  return { t, w: W, h: H, kp, score: 0.95 };
}

/** Frames every `dt` ms from t0 to t1, with the wrist moving from a to b. */
export function sequence({ t0 = 0, t1 = 1000, dt = 33, from = { x: 320, y: 300 }, to = from, ...rest }) {
  const frames = [];
  for (let t = t0; t <= t1; t += dt) {
    const k = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
    frames.push(hand({ ...rest, t, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }));
  }
  return frames;
}

export function seeded(seed = 7) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
