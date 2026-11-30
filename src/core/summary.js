/**
 * Session Summary (report 4.15, fig 4.14), built from a session's log (pure).
 *
 * The log holds timer events (blockStart/blockEnd/pause/resume/extend) and
 * command records { type: 'command', name, source, sprint, paused }.
 */

/** Focus time in ms, excluding paused time. */
export function focusedMs(log) {
  let total = 0;
  let blockStart = null;
  let inFocus = false;
  let pausedAt = null;
  let pausedInBlock = 0;

  for (const e of log) {
    if (e.type === 'blockStart') {
      inFocus = e.phase === 'focus';
      blockStart = e.at;
      pausedInBlock = 0;
      pausedAt = null;
    } else if (e.type === 'pause' && inFocus) {
      pausedAt = e.at;
    } else if (e.type === 'resume' && inFocus && pausedAt != null) {
      pausedInBlock += e.at - pausedAt;
      pausedAt = null;
    } else if (e.type === 'blockEnd' && e.phase === 'focus' && blockStart != null) {
      const stillPaused = pausedAt != null ? e.end - pausedAt : 0;
      total += Math.max(0, e.end - e.start - pausedInBlock - stillPaused);
      inFocus = false;
      blockStart = null;
    }
  }
  return total;
}

/**
 * Timeline blocks: focus / break / early (a focus block that ended early).
 * A sprint that was interrupted and then restored (accidental break undone
 * within 10 s) shows as focus, and the short undone break is left out.
 */
export function timeline(log) {
  const restoredAt = new Set(log.filter((e) => e.type === 'restoreSprint').map((e) => e.at));
  const ends = log.filter((e) => e.type === 'blockEnd');
  const blocks = [];
  for (let i = 0; i < ends.length; i++) {
    const e = ends[i];
    const undoneBreak = e.phase === 'break' && restoredAt.has(e.end);
    if (undoneBreak) continue;
    const resumedLater = e.phase === 'focus' && e.early && ends[i + 1]?.phase === 'break' && restoredAt.has(ends[i + 1].end);
    blocks.push({
      kind: e.phase === 'focus' ? (e.early && !resumedLater ? 'early' : 'focus') : 'break',
      sprint: e.sprint,
      ms: Math.max(1, e.end - e.start),
    });
  }
  return blocks;
}

/** Sprints worked on (a restored sprint counts once). */
export function sprintCount(log) {
  return new Set(log.filter((e) => e.type === 'blockEnd' && e.phase === 'focus').map((e) => e.sprint)).size;
}

/** "1h 40m", "25m", "0m" */
export function formatDuration(ms) {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

const BY = {
  voice: 'by voice',
  gesture: 'by gesture',
  key: 'from the keyboard',
  pointer: 'with a click',
  menu: 'from the menu',
  auto: 'automatically',
};
const PAUSE_BY = { ...BY, gesture: 'by palm gesture', auto: 'automatically when you stepped away' };

const times = (n) => (n === 1 ? 'once' : `${n} times`);

/**
 * One or two plain sentences about what changed during the session, e.g.
 * "Sprint 2 was extended by 5 minutes by voice. Paused 3 times by palm gesture."
 */
export function narrative(log, addMinutes = 5) {
  const commands = log.filter((e) => e.type === 'command');
  const sentences = [];

  // Extensions, grouped by sprint and source.
  const ext = new Map();
  for (const c of commands.filter((c) => c.name === 'addFiveMinutes')) {
    const key = `${c.sprint}|${c.source}`;
    ext.set(key, (ext.get(key) || 0) + addMinutes);
  }
  for (const [key, minutes] of ext) {
    const [sprint, source] = key.split('|');
    sentences.push(`Sprint ${sprint} was extended by ${minutes} minutes ${BY[source] ?? ''}`.trim() + '.');
  }

  // Pauses (only the toggles that paused), grouped by source.
  const pauses = new Map();
  for (const c of commands.filter((c) => c.name === 'togglePause' && c.paused)) {
    pauses.set(c.source, (pauses.get(c.source) || 0) + 1);
  }
  if (pauses.size === 1) {
    const [[source, n]] = pauses;
    sentences.push(`Paused ${times(n)} ${PAUSE_BY[source] ?? ''}`.trim() + '.');
  } else if (pauses.size > 1) {
    const total = [...pauses.values()].reduce((a, b) => a + b, 0);
    const parts = [...pauses].map(([source, n]) => `${n} ${PAUSE_BY[source] ?? source}`);
    sentences.push(`Paused ${times(total)}: ${parts.join(', ')}.`);
  }

  const restored = log.filter((e) => e.type === 'restoreSprint').length;
  const breaks = commands.filter((c) => c.name === 'switchToBreak').length - restored;
  if (breaks) sentences.push(`Took ${breaks === 1 ? 'a break' : `${breaks} breaks`} early.`);

  // Ended with End session… (the last block stopped early and nothing followed it).
  const lastEnd = log.filter((e) => e.type === 'blockEnd').at(-1);
  const endedEarly = log.at(-1)?.type === 'finished' && lastEnd?.early;
  if (endedEarly) {
    sentences.push(lastEnd.phase === 'focus'
      ? `Ended early during sprint ${lastEnd.sprint}.`
      : `Ended during the break after sprint ${lastEnd.sprint}.`);
  }

  return sentences.length ? sentences.join(' ') : 'No pauses or changes. The plan ran as set.';
}

export function buildSummary(record, thoughts = []) {
  const log = record?.log ?? [];
  return {
    task: record?.task ?? '',
    focusedMs: focusedMs(log),
    sprints: sprintCount(log),
    thoughtCount: thoughts.length,
    timeline: timeline(log),
    narrative: narrative(log),
  };
}
