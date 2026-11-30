/**
 * Web Audio engine. Every sound is generated: looping noise buffers for
 * brown / pink / rainfall, two detuned oscillators for binaural beats, and
 * a synthesized chime. No audio files.
 *
 * The AudioContext is created on the first user gesture (browser autoplay
 * rules). Until then calls are remembered and applied when it starts.
 */
import { brownNoise, pinkNoise, rainNoise, volumeToGain, binauralFrequencies } from './generators.js';

const LOOP_SECONDS = 8;
const FADE_S = 0.5;

export function createAudioEngine({ AudioContextImpl = globalThis.AudioContext ?? globalThis.webkitAudioContext } = {}) {
  let ctx = null;
  let master = null;
  let current = null; // { id, gain, stop() }
  let wanted = { id: null, volume: 62, muted: false };
  const buffers = new Map();

  function ensure() {
    if (ctx || !AudioContextImpl) return ctx;
    ctx = new AudioContextImpl();
    master = ctx.createGain();
    master.gain.value = volumeToGain(wanted.volume, wanted.muted);
    master.connect(ctx.destination);
    return ctx;
  }

  /** Call from a user gesture (click / key). Safe to call many times. */
  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
    apply();
  }

  function buffer(id) {
    if (buffers.has(id)) return buffers.get(id);
    const length = ctx.sampleRate * LOOP_SECONDS;
    const buf = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      if (id === 'brown') brownNoise(data);
      else if (id === 'pink') pinkNoise(data);
      else if (id === 'rain') rainNoise(data, ctx.sampleRate);
    }
    buffers.set(id, buf);
    return buf;
  }

  function startSource(id) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(master);
    const nodes = [];

    if (id === 'binaural') {
      const { left, right } = binauralFrequencies();
      for (const [freq, pan] of [[left, -1], [right, 1]]) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        const g = ctx.createGain();
        g.gain.value = 0.35;
        osc.connect(g).connect(p).connect(gain);
        osc.start();
        nodes.push(osc);
      }
    } else {
      const src = ctx.createBufferSource();
      src.buffer = buffer(id);
      src.loop = true;
      let out = src;
      if (id === 'rain') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 6000;
        out = src.connect(lp);
      }
      out.connect(gain);
      src.start(0, Math.random() * LOOP_SECONDS);
      nodes.push(src);
    }

    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + FADE_S);
    return {
      id,
      stop() {
        const s = ctx.currentTime;
        gain.gain.cancelScheduledValues(s);
        gain.gain.setValueAtTime(gain.gain.value, s);
        gain.gain.linearRampToValueAtTime(0, s + FADE_S);
        for (const n of nodes) n.stop(s + FADE_S + 0.05);
        setTimeout(() => gain.disconnect(), (FADE_S + 0.2) * 1000);
      },
    };
  }

  function apply() {
    if (!ctx) return;
    master.gain.setTargetAtTime(volumeToGain(wanted.volume, wanted.muted), ctx.currentTime, 0.05);
    if ((current?.id ?? null) === wanted.id) return;
    current?.stop(); // crossfade: old fades out while the new one fades in
    current = wanted.id ? startSource(wanted.id) : null;
  }

  /** id: 'brown' | 'rain' | 'pink' | 'binaural' | null (silence) */
  function setSound(id) {
    wanted.id = id;
    apply();
  }

  function setVolume(volume, muted) {
    wanted.volume = volume;
    wanted.muted = muted;
    apply();
  }

  /** Soft two-partial bell, independent of the soundscape volume. */
  function chime() {
    if (!ensure()) return;
    const t = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    out.gain.value = 0.18;
    out.connect(ctx.destination);
    for (const [freq, level, decay] of [[880, 1, 2.4], [1320, 0.35, 1.6], [1760, 0.12, 1.0]]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + decay + 0.05);
    }
    setTimeout(() => out.disconnect(), 3000);
  }

  return { unlock, setSound, setVolume, chime, get started() { return Boolean(ctx); } };
}
