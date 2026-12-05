/**
 * Voice robustness: mishearings of the trigger, Chrome's alternative
 * transcripts, and a fresh recognition session after each command.
 * Also: ml5 factories that return a Promise (presence / faceMesh).
 */
import { describe, it, expect, vi } from 'vitest';
import { parsePhrase, parseAlternatives } from '../src/input/voice/parser.js';
import { createSpeech } from '../src/input/voice/speech.js';
import { createPresenceController } from '../src/input/presence/presence.js';
import { createStore, initialState } from '../src/core/store.js';
import { createCommandBus } from '../src/core/commands.js';
import { registerTimerCommands } from '../src/core/timerCommands.js';
import { registerAppCommands } from '../src/core/appCommands.js';

describe('trigger mishearings', () => {
  it.each([
    'sudden though buy milk',
    'Suddenly thought buy milk',
    'sudden taught buy milk',
    'Sudan thought buy milk',
    'sudden thoughts: buy milk',
  ])('"%s" parks "Buy milk"', (raw) => {
    expect(parsePhrase(raw)?.args.text).toBe('Buy milk');
  });
  it('ordinary speech still does nothing', () => {
    expect(parsePhrase('I thought it was sudden')).toBe(null);
    expect(parsePhrase('the thought came suddenly')).toBe(null);
  });
});

describe('alternatives', () => {
  it('uses the first alternative that is a phrase', () => {
    const r = parseAlternatives(['some old thought buy milk', 'sudden thought buy milk']);
    expect(r.phrase.args.text).toBe('Buy milk');
    expect(r.text).toBe('sudden thought buy milk');
  });
  it('null when none matches', () => {
    expect(parseAlternatives(['hello', 'there'])).toBe(null);
  });
});

function fakeWin() {
  const instances = [];
  class SR {
    constructor() {
      instances.push(this);
      this.stopped = false;
    }
    start() {
      this.onstart?.();
    }
    stop() {
      this.stopped = true;
      this.onend?.();
    }
    abort() {}
  }
  return { win: { webkitSpeechRecognition: SR }, instances };
}

const result = (alts, isFinal = true) => {
  const r = alts.map((transcript) => ({ transcript }));
  r.isFinal = isFinal;
  return { resultIndex: 0, results: [r] };
};

describe('speech session', () => {
  it('asks for alternatives and passes them on', async () => {
    const { win, instances } = fakeWin();
    const onFinal = vi.fn(() => null);
    const s = createSpeech({ onFinal, onState: () => {}, win });
    await s.start();
    expect(instances[0].maxAlternatives).toBe(5);
    instances[0].onresult(result(['sadden fort', 'sudden thought x']));
    expect(onFinal).toHaveBeenCalledWith('sadden fort', ['sadden fort', 'sudden thought x']);
    expect(instances[0].stopped).toBe(false); // not a command: keep listening
  });

  it('starts a fresh session after a recognised command', async () => {
    vi.useFakeTimers();
    const { win, instances } = fakeWin();
    const s = createSpeech({ onFinal: () => ({ kind: 'thought' }), onState: () => {}, win });
    await s.start();
    instances[0].onresult(result(['sudden thought x']));
    expect(instances[0].stopped).toBe(true);
    vi.advanceTimersByTime(400);
    expect(instances.length).toBe(2);
    s.stop();
    vi.useRealTimers();
  });
});

describe('presence with ml5 returning a Promise', () => {
  it('awaits the faceMesh model before calling detect', async () => {
    vi.useFakeTimers();
    const store = createStore(initialState());
    const bus = createCommandBus(store);
    registerTimerCommands(bus);
    registerAppCommands(bus);
    const p = createPresenceController({ store, bus });
    const detect = vi.fn(async () => [{}]);
    const ml5 = { faceMesh: () => Promise.resolve({ ready: Promise.resolve(), detect }) };
    const lock = { run: (fn) => fn() };
    const h = await p.startDetection({ ml5, video: {}, lock });
    await vi.advanceTimersByTimeAsync(1100);
    expect(detect).toHaveBeenCalled();
    expect(store.getState().status.face).toBe('present');
    h.stop();
    vi.useRealTimers();
  });
});

describe('live capsule', () => {
  async function setup() {
    const { createVoiceController } = await import('../src/input/voice/voiceController.js');
    const store = createStore(initialState());
    const bus = createCommandBus(store);
    registerTimerCommands(bus);
    registerAppCommands(bus);
    return { store, voice: createVoiceController({ store, bus }) };
  }

  it('does not open for ordinary speech like "suddenly the…"', async () => {
    const { store, voice } = await setup();
    voice.interim('suddenly the build failed');
    expect(store.getState().ui.capsule).toBeFalsy();
  });

  it('closes by itself when no final transcript ever arrives', async () => {
    vi.useFakeTimers();
    const { store, voice } = await setup();
    voice.interim('sudden thought buy');
    expect(store.getState().ui.capsule?.live).toBe(true);
    vi.advanceTimersByTime(1000);
    voice.interim('sudden thought buy milk'); // still talking: stays open
    vi.advanceTimersByTime(2000);
    expect(store.getState().ui.capsule?.live).toBe(true);
    vi.advanceTimersByTime(600);
    expect(store.getState().ui.capsule).toBeFalsy();
    vi.useRealTimers();
  });
});

describe('repeated trigger', () => {
  it.each([
    'Sudden thought sudden thought sudden thought I want to eat a cake',
    'sudden thought, sudden thought: I want to eat a cake.',
    'sudden though sudden thought I want to eat a cake',
  ])('"%s" parks only the words after it', (raw) => {
    expect(parsePhrase(raw)?.args.text).toBe('I want to eat a cake');
  });
  it('the trigger said on its own is still nothing', () => {
    expect(parsePhrase('sudden thought sudden thought')).toBe(null);
  });
  it('words that follow the trigger later in the thought are kept', () => {
    expect(parsePhrase('sudden thought write about the sudden thought feature')?.args.text).toBe('Write about the sudden thought feature');
  });
});
