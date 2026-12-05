/**
 * Voice phrase parser (pure). Recognises the three phrases in the report:
 *
 *   "Sudden thought: <anything>"     -> parkThought { text }
 *   "Add five minutes" / "add 5 …"   -> addFiveMinutes
 *   "Start 25/50-minute sprint"      -> startSprint { minutes }
 *
 * Speech recognisers vary in punctuation, case and number style ("5",
 * "five", "fifty", "50-minute"), so input is normalised first.
 */

const NUMBER_WORDS = [
  [/\btwenty[\s-]?five\b/g, '25'],
  [/\bfifty\b/g, '50'],
  [/\bfive\b/g, '5'],
];

export function normalize(text) {
  let t = String(text || '').toLowerCase();
  t = t.replace(/[-–]/g, ' ').replace(/[^\p{L}\p{N}\s:]/gu, ' ');
  for (const [re, n] of NUMBER_WORDS) t = t.replace(re, n);
  return t.replace(/\s+/g, ' ').trim();
}

// The trigger, plus the ways Chrome commonly mishears it ("sudden though",
// "suddenly thought", "sudden taught", "sudan thought"...).
const THOUGHT = /\b(?:sudden(?:ly)?|sadden|sudan)\s+(?:thoughts?|though|taught|thot|fought)\b[\s:,.;'-]*/i;

// The trigger at the very start of the remaining text (repeats are dropped).
const LEADING_THOUGHT = new RegExp(`^[\\s:,.;'-]*(?:${THOUGHT.source})`, 'i');

/**
 * Text after "sudden thought", from the original transcript (keeps its casing).
 * A repeated trigger ("sudden thought, sudden thought, buy milk") is said
 * once in the thought: only the words after the last one are kept.
 */
export function thoughtText(raw) {
  const str = String(raw || '');
  const m = THOUGHT.exec(str);
  if (!m) return null;
  let rest = str.slice(m.index + m[0].length);
  for (let r = LEADING_THOUGHT.exec(rest); r; r = LEADING_THOUGHT.exec(rest)) rest = rest.slice(r[0].length);
  rest = rest.trim().replace(/[.!?]+$/, '').trim();
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : '';
}

/**
 * True while the user is saying a thought (for the live transcript). Needs
 * the whole trigger, so "suddenly the…" in normal speech doesn't show it.
 */
export function isThoughtStart(raw) {
  return THOUGHT.test(String(raw || ''));
}

/** First phrase recognised among the recogniser's alternatives (best first). */
export function parseAlternatives(alternatives) {
  for (const text of alternatives ?? []) {
    const phrase = parsePhrase(text);
    if (phrase) return { phrase, text };
  }
  return null;
}

/**
 * Returns { name, args, kind } for a recognised phrase, or null.
 * kind: 'thought' | 'add' | 'start'
 */
export function parsePhrase(raw) {
  const text = thoughtText(raw);
  if (text != null) {
    return text ? { kind: 'thought', name: 'parkThought', args: { text, via: 'voice' } } : null;
  }
  const t = normalize(raw);
  if (/\badd (?:another |an extra )?5 (?:more )?minutes?\b/.test(t)) {
    return { kind: 'add', name: 'addFiveMinutes', args: {} };
  }
  const start = /\bstart (?:a |the )?(25|50) ?minutes? (?:sprint|session|focus)\b/.exec(t);
  if (start) return { kind: 'start', name: 'startSprint', args: { minutes: Number(start[1]) } };
  return null;
}
