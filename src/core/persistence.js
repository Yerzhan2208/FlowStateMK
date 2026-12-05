/**
 * localStorage persistence. Nothing leaves the device. Every read and write
 * is wrapped: private windows, full quota or blocked storage must never
 * break the app, it just forgets.
 */
export const KEYS = Object.freeze({
  prefs: 'fsmk.v1.prefs',
  history: 'fsmk.v1.sessions',
  thoughts: 'fsmk.v1.thoughts',
  active: 'fsmk.v1.active',
});

/** If the tab was gone longer than this, a running session comes back paused. */
export const RESUME_GRACE_MS = 60_000;

function safeStorage(storage) {
  try {
    return storage ?? globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createPersistence(storage) {
  const store = safeStorage(storage);

  function read(key, fallback) {
    try {
      const raw = store?.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      if (value == null) store?.removeItem(key);
      else store?.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  return { read, write };
}

/** What we keep between visits, picked from state. */
export function prefsFrom(state) {
  return {
    sound: { id: state.sound.id, volume: state.sound.volume, muted: state.sound.muted },
    view: { hints: state.view.hints, glow: state.view.glow, presence: state.view.presence, hand: state.view.hand, palmHoldMs: state.view.palmHoldMs },
    draft: state.draft,
    setupDone: state.setupDone,
    // Remember devices the user turned on, to restart them next time without a prompt.
    devices: {
      camera: state.devices.camera === 'on' || state.devices.camera === 'starting' ? 'on' : 'off',
      mic: state.devices.mic === 'on' || state.devices.mic === 'starting' ? 'on' : 'off',
    },
  };
}

export function activeFrom(state, now) {
  if (!state.session) return null;
  return { session: state.session, timer: state.timer, log: state.log, savedAt: now };
}

/**
 * Restore a running session. If the page was away longer than the grace
 * period, it comes back paused with the time it had when it was last seen,
 * instead of silently running through every remaining sprint.
 */
export function restoreActive(saved, now) {
  if (!saved?.session || !saved.timer) return null;
  const { timer } = saved;
  if (timer.phase !== 'focus' && timer.phase !== 'break') return null;
  if (timer.paused || now - saved.savedAt <= RESUME_GRACE_MS) return saved;
  const left = Math.max(0, timer.endsAt - saved.savedAt);
  return {
    ...saved,
    timer: { ...timer, paused: true, endsAt: null, remainingMs: left },
    log: [...saved.log, { type: 'pause', at: saved.savedAt }],
  };
}
