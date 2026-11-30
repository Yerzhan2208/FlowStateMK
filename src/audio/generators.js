/**
 * Noise generators (pure: fill a Float32Array). Used to build looping
 * AudioBuffers, so no audio files are needed. `rand` is injectable so tests
 * are deterministic.
 */

/** White noise in [-1, 1]. */
export function whiteNoise(out, rand = Math.random) {
  for (let i = 0; i < out.length; i++) out[i] = rand() * 2 - 1;
  return out;
}

/** Brown (red) noise: integrated white noise, leaky so it stays centred. */
export function brownNoise(out, rand = Math.random) {
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const white = rand() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    out[i] = last * 3.5;
  }
  return normalize(out, 0.9);
}

/** Pink noise (-3 dB/octave), Paul Kellet's refined filter. */
export function pinkNoise(out, rand = Math.random) {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < out.length; i++) {
    const white = rand() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
  }
  return normalize(out, 0.9);
}

/**
 * Rainfall: a soft pink-noise bed plus many short, randomly spaced drop
 * transients (decaying noise bursts). The bed is low-passed later by a
 * BiquadFilter in the audio graph.
 */
export function rainNoise(out, sampleRate, rand = Math.random) {
  pinkNoise(out, rand);
  for (let i = 0; i < out.length; i++) out[i] *= 0.55;
  const drops = Math.floor((out.length / sampleRate) * 120); // ~120 drops per second
  for (let d = 0; d < drops; d++) {
    const start = Math.floor(rand() * out.length);
    const len = Math.floor(sampleRate * (0.004 + rand() * 0.012));
    const amp = 0.05 + rand() * 0.25;
    for (let j = 0; j < len && start + j < out.length; j++) {
      out[start + j] += (rand() * 2 - 1) * amp * Math.exp((-6 * j) / len);
    }
  }
  return normalize(out, 0.9);
}

/** Scale so the loudest sample is `peak`. */
export function normalize(out, peak = 1) {
  let max = 0;
  for (let i = 0; i < out.length; i++) max = Math.max(max, Math.abs(out[i]));
  if (max > 0) {
    const k = peak / max;
    for (let i = 0; i < out.length; i++) out[i] *= k;
  }
  return out;
}

/**
 * Volume slider (0–100) to gain. Squared, because loudness is roughly
 * logarithmic: a linear gain makes the top half of the slider feel flat.
 */
export function volumeToGain(volume, muted = false, max = 0.6) {
  if (muted) return 0;
  const v = Math.min(100, Math.max(0, volume)) / 100;
  return v * v * max;
}

/** Binaural beat pair: a carrier and carrier + beat, one per ear. */
export function binauralFrequencies(carrier = 200, beat = 10) {
  return { left: carrier, right: carrier + beat };
}
