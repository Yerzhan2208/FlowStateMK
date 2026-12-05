/**
 * Turns the camera (hand gestures + presence) and the microphone (voice) on
 * and off, and keeps state.devices / state.status honest. A denied or
 * missing device just shows its chip as off; the app stays fully usable by
 * keyboard and pointer.
 *
 * Voice and presence plug in through `extensions` so each input module can
 * be built and tested on its own.
 */
import { openCamera, permissionState } from './camera.js';
import { loadMl5 } from './ml5loader.js';
import { createVisionLock, createScheduler } from './vision.js';
import { startHandTracking } from './hand/handTracker.js';
import { pickHand } from './hand/landmarks.js';
import { config } from '../config.js';

export function createDevices({ store, win, gestures, extensions = {} }) {
  const lock = createVisionLock();
  const scheduler = createScheduler(win);
  let camera = null;
  let hand = null;
  let presence = null;
  let starting = null;

  const setDevice = (name, value) => store.setState((s) => ({ devices: { ...s.devices, [name]: value } }));
  const setStatus = (patch) => store.setState((s) => ({ status: { ...s.status, ...patch } }));

  async function enableCamera() {
    if (camera || starting) return starting;
    setDevice('camera', 'starting');
    starting = (async () => {
      try {
        camera = await openCamera();
        const ml5 = await loadMl5();
        hand = await startHandTracking({
          ml5,
          video: camera.video,
          lock,
          scheduler,
          onFrame: gestures.onFrame,
          pick: (hands) => pickHand(hands, store.getState().view.hand, config.gestures.handednessSwapped),
        });
        setDevice('camera', 'on');
        setStatus({ hand: 'idle' });
        presence = (await extensions.startPresence?.({ ml5, video: camera.video, lock })) ?? null;
        return true;
      } catch (err) {
        console.warn('[camera]', err);
        camera?.stop();
        camera = null;
        setDevice('camera', err?.code ?? 'error');
        setStatus({ hand: 'off', face: 'off' });
        return false;
      } finally {
        starting = null;
      }
    })();
    return starting;
  }

  function disableCamera() {
    hand?.stop();
    presence?.stop();
    camera?.stop();
    hand = presence = camera = null;
    setDevice('camera', 'off');
    setStatus({ hand: 'off', face: 'off' });
    store.setState((s) => ({ gesture: { palm: 0, volume: null } }));
  }

  /** Start devices the user already allowed before, without prompting. */
  async function restore(prefs) {
    if (prefs?.camera === 'on' && (await permissionState('camera')) === 'granted') enableCamera();
    if (prefs?.mic === 'on' && (await permissionState('microphone')) === 'granted') extensions.enableMic?.();
  }

  return {
    enableCamera,
    disableCamera,
    toggleCamera: () => (camera || starting ? disableCamera() : enableCamera()),
    restore,
    scheduler,
    lock,
    get video() {
      return camera?.video ?? null;
    },
  };
}
