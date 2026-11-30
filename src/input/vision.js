/**
 * Shared helpers for the ml5 models.
 *
 * - createVisionLock: handPose and faceMesh never run inference at the same
 *   time (CLAUDE.md). A caller that finds the lock busy skips this turn.
 * - createScheduler: runs the detection loop on the animation frames of
 *   whichever window is visible. A hidden tab gets no requestAnimationFrame,
 *   so when compact mode opens a Picture-in-Picture window the loop moves
 *   there (Phase 7); otherwise it falls back to timers.
 */
export function createVisionLock() {
  let busy = false;
  return {
    async run(fn) {
      if (busy) return undefined;
      busy = true;
      try {
        return await fn();
      } finally {
        busy = false;
      }
    },
    get busy() {
      return busy;
    },
  };
}

export function createScheduler(mainWindow, { maxFps = 30 } = {}) {
  let target = null; // a visible extra window (PiP), if any
  const minGap = 1000 / maxFps;
  let last = 0;

  function next(fn) {
    const win = target && !target.closed ? target : mainWindow;
    const hidden = win.document.visibilityState === 'hidden';
    const run = () => {
      const now = performance.now();
      const wait = minGap - (now - last);
      if (wait > 1) {
        win.setTimeout(() => {
          last = performance.now();
          fn();
        }, wait);
      } else {
        last = now;
        fn();
      }
    };
    if (hidden) win.setTimeout(run, minGap);
    else win.requestAnimationFrame(run);
  }

  return {
    next,
    setWindow(win) {
      target = win;
    },
  };
}
