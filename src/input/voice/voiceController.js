/**
 * Voice route: phrases -> the same commands as keys and menus (source:
 * 'voice'), plus the transcript capsule (report 4.11, fig 4.10).
 *
 * - "Sudden thought: …" parks the thought; the capsule shows what was heard
 *   with Undo / Edit for 4 s while the timer keeps running.
 * - "Add five minutes" extends the block.
 * - "Start 50-minute sprint" starts a session from Start Session (Q8).
 * Every recognised phrase gives visible feedback straight away.
 */
import { parseAlternatives, isThoughtStart, thoughtText } from './parser.js';
import { createSpeech, speechSupported } from './speech.js';
import { config } from '../../config.js';

export function createVoiceController({ store, bus, signals, win = globalThis, speechFactory = createSpeech }) {
  let speech = null;

  const setMic = (value) => {
    store.setState((s) => ({
      devices: { ...s.devices, mic: value, micLocal: speech?.local ?? false },
      status: { ...s.status, mic: value === 'on' ? 'listening' : 'off' },
    }));
  };
  const toast = (text) => store.setState((s) => ({ ui: { ...s.ui, toast: { text, at: Date.now() } } }));
  const capsule = (value) => store.setState((s) => ({ ui: { ...s.ui, capsule: value } }));

  /** Handle a final transcript. Exposed for tests and the dev console. */
  function hear(best, alternatives = []) {
    clearTimeout(liveTimer);
    const list = [best, ...alternatives.filter((a) => a !== best)];
    signals?.emit({ type: 'heard', text: best, alternatives: list });
    // Chrome's top guess often mishears the trigger; check its alternatives too.
    const match = parseAlternatives(list);
    const phrase = match?.phrase ?? null;
    const raw = match?.text ?? best;
    if (!phrase) {
      // A started thought that ended with no words: drop the live capsule.
      if (store.getState().ui.capsule?.live) capsule(null);
      return null;
    }
    signals?.emit({ type: 'phrase', kind: phrase.kind, text: raw });

    if (phrase.kind === 'thought') {
      if (!bus.isEnabled('parkThought')) {
        capsule(null);
        toast(`Heard “Sudden thought: ${phrase.args.text}”. Start a session to park thoughts.`);
        return phrase;
      }
      bus.dispatch('parkThought', phrase.args, { source: 'voice' });
      const thought = store.getState().thoughts[0];
      capsule({ thoughtId: thought.id, text: thought.text, at: Date.now(), until: Date.now() + config.voice.capsuleMs });
      return phrase;
    }

    if (phrase.kind === 'add') {
      if (bus.dispatch('addFiveMinutes', {}, { source: 'voice' })) toast('Heard “add 5 minutes”: added 5 minutes');
      else toast('Heard “add 5 minutes”. Start a session first.');
      return phrase;
    }

    if (phrase.kind === 'start') {
      const { minutes } = phrase.args;
      if (bus.isEnabled('startSession')) {
        bus.dispatch('setSprintLength', { minutes }, { source: 'voice' });
        bus.dispatch('startSession', {}, { source: 'voice' });
        toast(`Heard “start ${minutes}-minute sprint”: started`);
      } else {
        toast(`Heard “start ${minutes}-minute sprint”. End this session first (Session › End session…).`);
      }
    }
    return phrase;
  }

  // The live capsule closes on the final transcript, but a recognition
  // session can end without one (restart, silence, network): never leave it up.
  let liveTimer = null;
  function clearLive() {
    clearTimeout(liveTimer);
    liveTimer = null;
    if (store.getState().ui.capsule?.live) capsule(null);
  }

  function interim(raw) {
    if (!isThoughtStart(raw)) return;
    capsule({ live: true, text: thoughtText(raw) ?? '', at: Date.now() });
    clearTimeout(liveTimer);
    liveTimer = setTimeout(clearLive, config.voice.liveCapsuleMs);
  }

  async function enable() {
    if (!speechSupported(win)) {
      setMic('unsupported');
      return false;
    }
    speech ??= speechFactory({ onFinal: hear, onInterim: interim, onState: setMic, win });
    return speech.start();
  }

  function disable() {
    clearLive();
    speech?.stop();
  }

  return {
    hear,
    interim,
    enable,
    disable,
    toggle: () => (['on', 'starting'].includes(store.getState().devices.mic) ? disable() : enable()),
  };
}
