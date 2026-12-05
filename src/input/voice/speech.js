/**
 * Continuous speech recognition (Web Speech API, desktop Chrome). Restarts
 * itself on `end` while wanted. Uses on-device recognition when the browser
 * offers it, so audio does not leave the device; `local` reports which.
 *
 * createSpeech({ onFinal, onInterim, onState }) -> { start, stop, get local }
 * onFinal(text, alternatives) gets up to MAX_ALTERNATIVES transcripts, best
 * first; if it returns a truthy value (a command was recognised) the session
 * is ended and a fresh one starts, so the next phrase is not judged in the
 * context of a long continuous session.
 * onState(value): 'starting' | 'on' | 'off' | 'denied' | 'error' | 'unsupported'
 */
import { config } from '../../config.js';

const MAX_ALTERNATIVES = 5;
// Hints for recognisers that support contextual biasing (newer Chrome); ignored elsewhere.
const BIAS_PHRASES = ['sudden thought', 'add five minutes', 'start 25 minute sprint', 'start 50 minute sprint'];

export function speechSupported(win = globalThis) {
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export function createSpeech({ onFinal, onInterim, onState, win = globalThis, lang = config.voice.lang }) {
  const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
  let rec = null;
  let wanted = false;
  let local = false;
  let restartTimer = null;

  async function preferOnDevice() {
    // Chrome's on-device recognition (newer versions). Fall back silently.
    try {
      if (typeof SR.available === 'function') {
        const status = await SR.available({ langs: [lang], processLocally: true });
        if (status === 'downloadable' && typeof SR.install === 'function') {
          await SR.install({ langs: [lang], processLocally: true });
          return true;
        }
        return status === 'available';
      }
    } catch {
      /* not supported */
    }
    return false;
  }

  function build() {
    rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang;
    rec.maxAlternatives = MAX_ALTERNATIVES;
    if (local && 'processLocally' in rec) rec.processLocally = true;
    try {
      if (local && 'phrases' in rec && win.SpeechRecognitionPhrase) {
        rec.phrases = BIAS_PHRASES.map((p) => new win.SpeechRecognitionPhrase(p, 5));
      }
    } catch {
      /* biasing not available for this recogniser */
    }

    rec.onstart = () => onState('on');
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0]?.transcript ?? '';
        if (r.isFinal) {
          const alternatives = Array.from({ length: r.length }, (_, k) => r[k]?.transcript ?? '').filter(Boolean);
          if (onFinal(text, alternatives)) {
            try {
              rec.stop(); // onend starts a fresh session
            } catch {
              /* already stopping */
            }
          }
        } else onInterim?.(text);
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        wanted = false;
        onState('denied');
      } else if (e.error === 'audio-capture') {
        wanted = false;
        onState('error');
      } else if ((e.error === 'language-not-supported' || e.error === 'phrases-not-supported') && local) {
        local = false; // retry with the browser's default service
      }
      // 'no-speech', 'aborted', 'network': onend restarts
    };
    rec.onend = () => {
      if (!wanted) return;
      clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        if (!wanted) return;
        try {
          build();
          rec.start();
        } catch {
          onState('error');
        }
      }, config.voice.restartDelayMs);
    };
  }

  return {
    async start() {
      if (!SR) {
        onState('unsupported');
        return false;
      }
      if (wanted) return true;
      wanted = true;
      onState('starting');
      local = await preferOnDevice();
      try {
        build();
        rec.start();
        return true;
      } catch {
        wanted = false;
        onState('error');
        return false;
      }
    },
    stop() {
      wanted = false;
      clearTimeout(restartTimer);
      try {
        rec?.abort();
      } catch {
        /* already stopped */
      }
      rec = null;
      onState('off');
    },
    get local() {
      return local;
    },
  };
}
