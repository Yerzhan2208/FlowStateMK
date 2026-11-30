/**
 * One shared camera stream, opened through p5's createCapture (instance
 * mode). handPose, faceMesh and every camera view read the same <video>.
 * p5 is imported on demand so the keyboard-only path never loads it.
 */
import { config } from '../config.js';

export class CameraError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'denied' | 'unsupported' | 'error'
  }
}

export async function openCamera({ width = config.camera.width, height = config.camera.height } = {}) {
  const media = globalThis.navigator?.mediaDevices;
  if (!media?.getUserMedia) throw new CameraError('unsupported', 'This browser has no camera access.');

  // Ask once ourselves so a denial gives a clear error (p5 only logs it).
  try {
    const probe = await media.getUserMedia({ video: true, audio: false });
    probe.getTracks().forEach((t) => t.stop());
  } catch (err) {
    const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
    throw new CameraError(denied ? 'denied' : 'error', err?.message ?? 'Camera unavailable');
  }

  const { default: P5 } = await import('p5');
  let capture;
  let instance;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new CameraError('error', 'Camera did not start')), 10_000);
    instance = new P5((p) => {
      p.setup = () => {
        p.noCanvas();
        capture = p.createCapture({ video: { width, height, facingMode: 'user' }, audio: false });
        capture.hide();
        const el = capture.elt;
        el.setAttribute('playsinline', '');
        el.muted = true;
        const ready = () => {
          clearTimeout(timeout);
          resolve();
        };
        if (el.readyState >= 2) ready();
        else el.addEventListener('loadeddata', ready, { once: true });
      };
    });
  });

  const video = capture.elt;
  return {
    video,
    stop() {
      video.srcObject?.getTracks?.().forEach((t) => t.stop());
      capture.remove();
      instance.remove();
    },
  };
}

/** Has the user already granted the camera (so we can start without a prompt)? */
export async function permissionState(name) {
  try {
    const status = await globalThis.navigator.permissions.query({ name });
    return status.state; // 'granted' | 'denied' | 'prompt'
  } catch {
    return 'unknown';
  }
}
