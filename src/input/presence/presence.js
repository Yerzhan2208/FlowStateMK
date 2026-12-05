/**
 * Presence (report 4.13, fig 4.12).
 *
 * faceMesh runs once per second (not every frame). If no face is seen for
 * the time set in View › Presence (60 s / 2 min / off) while a session is
 * running, the timer pauses itself (source 'auto') and the Present chip
 * shows "No face". When a face returns, a message box says what happened:
 * "No face was seen by the camera for 60 seconds, so Sprint 2 paused at
 * 12:04 left. Nothing else changed." with Resume / Keep paused.
 *
 * The long timeout is deliberate: lighting, angle, occlusion and video
 * quality cause short misses, and a false pause is worse than a late one.
 */
import { remaining, isRunning } from '../../core/timer.js';
import { formatClock } from '../../core/display.js';
import { config } from '../../config.js';

/** Pure: tracks how long the face has been missing. */
export function createAbsenceTracker() {
  let absentSince = null;
  return {
    update(present, now) {
      if (present) {
        const was = absentSince;
        absentSince = null;
        return { present: true, absentMs: 0, returned: was != null };
      }
      absentSince ??= now;
      return { present: false, absentMs: now - absentSince, returned: false };
    },
  };
}

export function awayLimitMs(state) {
  const v = state.view.presence;
  if (v === 'off' || state.session?.options?.presence === false) return null;
  return (Number(v) || config.presence.defaultAwayS) * 1000;
}

/** "60 seconds" / "2 minutes" */
export function describeWait(ms) {
  const s = Math.round(ms / 1000);
  return s % 60 === 0 && s >= 120 ? `${s / 60} minutes` : `${s} seconds`;
}

/** The sentence in the Welcome back box. */
export function awayMessage(away) {
  const what = away.phase === 'break' ? `the break after sprint ${away.sprint}` : `Sprint ${away.sprint}`;
  return `No face was seen by the camera for ${describeWait(away.limitMs)}, so ${what} paused at ${away.left} left. Nothing else changed.`;
}

/**
 * Controller: feed it one check per second with onCheck(facePresent, now).
 * startDetection() wires it to ml5 faceMesh on the shared camera.
 */
export function createPresenceController({ store, bus }) {
  const tracker = createAbsenceTracker();
  let timer = null;
  let model = null;

  function setFace(value) {
    if (store.getState().status.face !== value) store.setState((s) => ({ status: { ...s.status, face: value } }));
  }

  function onCheck(present, now) {
    const r = tracker.update(present, now);
    setFace(r.present ? 'present' : 'absent');
    const state = store.getState();

    if (!r.present) {
      const limit = awayLimitMs(state);
      const running = state.session && isRunning(state.timer) && !state.timer.paused;
      if (limit != null && running && r.absentMs >= limit && !state.ui.away) {
        const left = formatClock(remaining(state.timer, now));
        const away = { limitMs: limit, sprint: state.timer.sprintIndex, phase: state.timer.phase, left, at: now };
        bus.dispatch('togglePause', {}, { source: 'auto' });
        store.setState((s) => ({ ui: { ...s.ui, away } }));
      }
      return;
    }

    // Face is back: explain the pause, unless the user already resumed some other way.
    if (r.returned && state.ui.away) {
      if (state.session && state.timer.paused) {
        store.setState((s) => ({ ui: { ...s.ui, overlay: { type: 'away', ...s.ui.away }, away: null, menu: null } }));
      } else {
        store.setState((s) => ({ ui: { ...s.ui, away: null } }));
      }
    }
  }

  /** Start faceMesh on the shared video; one check per second through the vision lock. */
  async function startDetection({ ml5, video, lock }) {
    if (!model) {
      // ml5 1.x returns a Promise from its factories when p5 is not a global
      // (we use p5 in instance mode), and the instance otherwise: await both.
      const m = await ml5.faceMesh({ maxFaces: 1, refineLandmarks: false, flipped: true });
      await m.ready;
      model = m;
    }
    let stopped = false;
    async function check() {
      if (stopped) return;
      let faces;
      try {
        faces = await lock.run(() => model.detect(video));
      } catch (err) {
        console.warn('[presence] detect failed', err);
        faces = null;
      }
      if (faces === null) {
        timer = setTimeout(check, config.presence.checkIntervalMs); // try again next second; never count as "no face"
        return;
      }
      if (faces === undefined) {
        timer = setTimeout(check, 100); // hand model busy: try again shortly
        return;
      }
      onCheck(faces.length > 0, Date.now());
      timer = setTimeout(check, config.presence.checkIntervalMs);
    }
    timer = setTimeout(check, config.presence.checkIntervalMs);
    setFace('present');
    return {
      stop() {
        stopped = true;
        clearTimeout(timer);
        setFace('off');
      },
    };
  }

  return { onCheck, startDetection };
}
