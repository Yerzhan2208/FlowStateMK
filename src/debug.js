/**
 * /debug.html: camera + landmarks + live classifier output + fixture recorder.
 * Uses the same modules as the app, so what you tune here is what runs there.
 */
import { openCamera } from './input/camera.js';
import { loadMl5 } from './input/ml5loader.js';
import { createVisionLock, createScheduler } from './input/vision.js';
import { startHandTracking } from './input/hand/handTracker.js';
import { createOpenPalm, createSwipe, createWristVolume } from './input/hand/detectors.js';
import { isOpenPalm, isFist, handSize, wristNorm, fingerExtended, thumbExtended, FINGERS } from './input/hand/landmarks.js';
import { mountCameraView } from './ui/cameraView.js';
import { config } from './config.js';

const out = document.getElementById('out');
const log = document.getElementById('log');
const startBtn = document.getElementById('start');
const recBtn = document.getElementById('rec');
const labelSel = document.getElementById('label');

const palm = createOpenPalm(config.gestures.openPalm);
const swipe = createSwipe(config.gestures.swipe);
let volumeLevel = 50;
const volume = createWristVolume({ ...config.gestures.wristVolume, getVolume: () => volumeLevel });

let camera = null;
let last = null;
let fps = 0;
let frames = 0;
let fpsAt = performance.now();
let recording = null;

const note = (text) => {
  log.textContent = `${new Date().toLocaleTimeString()}  ${text}\n${log.textContent}`.slice(0, 4000);
};

function onFrame(frame, t) {
  last = frame;
  frames++;
  if (t - fpsAt > 1000) {
    fps = Math.round((frames * 1000) / (t - fpsAt));
    frames = 0;
    fpsAt = t;
  }
  if (recording) recording.frames.push(frame ? { t: Math.round(t - recording.t0), w: frame.w, h: frame.h, kp: round(frame.kp), score: frame.score } : null);

  const v = volume.update(frame, t);
  if (v.value != null) volumeLevel = v.value;
  if (v.started) note('volume: started');
  if (v.ended) note(`volume: locked at ${v.value} (${v.ended})`);
  const busy = v.phase === 'active' || v.phase === 'arming';
  const p = busy ? { progress: 0 } : palm.update(frame);
  const s = busy ? { fired: false } : swipe.update(frame);
  if (p.fired) note('OPEN PALM → togglePause');
  if (s.fired) note(`SWIPE ${s.direction}`);

  if (!frame) {
    out.textContent = `fps ${fps}\nno hand`;
    return;
  }
  const w = wristNorm(frame);
  out.textContent = [
    `fps ${fps}    score ${frame.score.toFixed(2)}`,
    `hand size ${handSize(frame.kp).toFixed(0)} px   (min ${config.gestures.minHandSizePx})`,
    `wrist x ${w.x.toFixed(2)}  y ${w.y.toFixed(2)}`,
    `thumb ${thumbExtended(frame.kp) ? 'out' : 'in'}  ${FINGERS.map((f) => `${f.split('_')[0]} ${fingerExtended(frame.kp, f) ? 'out' : 'in'}`).join('  ')}`,
    `open palm ${isOpenPalm(frame.kp)}   fist ${isFist(frame.kp)}`,
    `palm hold ${(p.progress * 100).toFixed(0)}%`,
    `volume ${v.phase}${v.value != null ? ` → ${v.value}%` : ''}${v.riseCm != null ? `  (rise ${v.riseCm.toFixed(1)} cm)` : ''}`,
    recording ? `● recording ${recording.label}…` : '',
  ].join('\n');
}

function round(kp) {
  const o = {};
  for (const [k, p] of Object.entries(kp)) o[k] = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
  return o;
}

startBtn.addEventListener('click', async () => {
  if (camera) return;
  startBtn.disabled = true;
  out.textContent = 'Starting camera and loading the hand model…';
  try {
    camera = await openCamera();
    const ml5 = await loadMl5();
    await startHandTracking({ ml5, video: camera.video, lock: createVisionLock(), scheduler: createScheduler(window), onFrame });
    await mountCameraView(document.getElementById('view'), {
      width: 640,
      height: 480,
      getVideo: () => camera.video,
      getFrame: () => last,
      target: true,
    });
    startBtn.textContent = 'Camera on';
  } catch (err) {
    out.textContent = `Camera failed: ${err.code ?? ''} ${err.message}`;
    startBtn.disabled = false;
  }
});

recBtn.addEventListener('click', () => {
  if (!camera || recording) return;
  recording = { label: labelSel.value, t0: performance.now(), frames: [] };
  note(`recording ${recording.label} in 4 s…`);
  setTimeout(() => {
    const data = { label: recording.label, recordedAt: new Date().toISOString(), frames: recording.frames };
    recording = null;
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${data.label}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    note(`saved ${data.frames.length} frames → move the file into tests/fixtures/landmarks/`);
  }, 4000);
});
