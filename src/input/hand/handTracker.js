/**
 * ml5 handPose loop. The model is loaded once and reused. Frames go to
 * onFrame(frame | null, t) as fast as the scheduler allows (capped at 30 fps).
 */
import { toFrame } from './landmarks.js';

let modelPromise = null;

export function loadHandPose(ml5) {
  if (!modelPromise) {
    modelPromise = (async () => {
      const model = ml5.handPose({ maxHands: 1, flipped: true, modelType: 'lite' });
      await model.ready;
      return model;
    })().catch((err) => {
      modelPromise = null;
      throw err;
    });
  }
  return modelPromise;
}

export async function startHandTracking({ ml5, video, lock, scheduler, onFrame }) {
  const model = await loadHandPose(ml5);
  let running = true;

  async function step() {
    if (!running) return;
    try {
      const t = performance.now();
      const hands = await lock.run(() => model.detect(video));
      if (hands !== undefined && running) onFrame(toFrame(hands?.[0], video, t), t);
    } catch (err) {
      console.warn('[hand] detect failed', err);
    }
    if (running) scheduler.next(step);
  }
  scheduler.next(step);

  return {
    stop() {
      running = false;
    },
  };
}
