/**
 * Session lifecycle (pure). A session is what the user set up on Start
 * Session; the timer runs inside it. When the timer finishes (or the user
 * ends early) the session becomes a history record that the Summary and the
 * Recent sessions list read.
 */
import * as T from './timer.js';

export const HISTORY_LIMIT = 30;

let counter = 0;
export function newId(prefix, now) {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${now.toString(36)}_${counter.toString(36)}`;
}

export function defaultDraft() {
  return {
    task: '',
    sprintMin: 25,
    sprints: 4,
    breakMin: 5,
    sound: 'brown',
    options: { presence: true, chime: true },
  };
}

/** Draft pre-filled from the most recent session, if any. */
export function draftFrom(history, base = defaultDraft()) {
  const last = history?.[0];
  if (!last) return base;
  return {
    ...base,
    sprintMin: last.sprintMin,
    sprints: last.sprints,
    breakMin: last.breakMin ?? base.breakMin,
    sound: last.sound ?? base.sound,
    options: { ...base.options, ...last.options },
  };
}

export function createSession(setup, now) {
  return {
    id: newId('s', now),
    task: (setup.task || '').trim() || 'Focus session',
    sprintMin: setup.sprintMin,
    sprints: setup.sprints,
    breakMin: setup.breakMin ?? 5,
    sound: setup.sound ?? 'brown',
    options: { presence: true, chime: true, ...setup.options },
    startedAt: now,
  };
}

/** Total planned length: sprints plus a break between each pair (no break after the last). */
export function plannedMinutes({ sprintMin, sprints, breakMin = 5 }) {
  return sprints * sprintMin + Math.max(0, sprints - 1) * breakMin;
}

/** Partial state that starts a session from a setup (draft or history record). */
export function startSessionState(state, setup, now) {
  const session = createSession(setup, now);
  const { timer, events } = T.start(session, now);
  return {
    session,
    timer,
    log: events,
    screen: 'focus',
    sound: session.sound === 'none' ? { ...state.sound, id: 'none' } : { ...state.sound, id: session.sound },
    // Remember these settings for the next form (the setup may be a full history record).
    // The task is cleared: repeating a session is what Recent sessions is for.
    draft: {
      task: '',
      sprintMin: session.sprintMin,
      sprints: session.sprints,
      breakMin: session.breakMin,
      sound: session.sound,
      options: session.options,
    },
    ui: { ...state.ui, overlay: null, menu: null },
  };
}

/** Turn the running session into a history record and leave the session. */
export function finishSessionState(state, finishedTimer, events, now, nextScreen = 'summary') {
  const log = [...state.log, ...events];
  const record = {
    ...state.session,
    endedAt: now,
    log,
  };
  return {
    session: null,
    timer: T.createTimer(),
    log: [],
    history: [record, ...state.history.filter((r) => r.id !== record.id)].slice(0, HISTORY_LIMIT),
    lastSummaryId: record.id,
    screen: nextScreen,
    ui: { ...state.ui, overlay: null, menu: null },
  };
}

/**
 * Merge a timer transition into state. If it finished the session, the
 * session is saved and the Summary opens.
 */
export function applyTimer(state, { timer, events }, now) {
  if (timer === state.timer && events.length === 0) return null;
  if (timer.phase === 'finished' && state.session) {
    return finishSessionState(state, timer, events, now, 'summary');
  }
  return { timer, log: events.length ? [...state.log, ...events] : state.log };
}

/** Thoughts that belong to a session, newest first. */
export function sessionThoughts(thoughts, sessionId) {
  return thoughts.filter((t) => t.sessionId === sessionId).sort((a, b) => b.createdAt - a.createdAt);
}
