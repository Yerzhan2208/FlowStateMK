// @vitest-environment jsdom
/**
 * Phase 5: voice phrases reach the same commands, with the transcript
 * capsule (fig 4.10), Undo / Edit for 4 s and the "New · just parked" card.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { returningStorage, memoryStorage, mountDom, startFromForm, $, $$, text } from './helpers.js';

let app;
let fakeSpeech;

function fakeFactory({ onFinal, onInterim, onState }) {
  fakeSpeech = {
    say: (t) => onFinal(t),
    partial: (t) => onInterim(t),
    async start() {
      onState('on');
      return true;
    },
    stop: () => onState('off'),
    local: true,
  };
  return fakeSpeech;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  window.webkitSpeechRecognition = function () {}; // "supported"
  mountDom();
  app = createApp(document, { storage: returningStorage(), speechFactory: fakeFactory, effects: { copyText() {} } });
});
afterEach(() => {
  app.destroy();
  delete window.webkitSpeechRecognition;
  vi.useRealTimers();
});

const state = () => app.store.getState();

describe('voice', () => {
  it('turning the mic on shows the Mic chip listening', async () => {
    await app.voice.enable();
    expect(state().status.mic).toBe('listening');
    startFromForm({ task: 'Voice' });
    expect($$('.chip')[1].textContent).toBe('Mic');
  });

  it('"Sudden thought: …" parks it, shows the capsule with Undo/Edit for 4 s; timer keeps running', async () => {
    await app.voice.enable();
    startFromForm({ task: 'Voice' });
    fakeSpeech.partial('sudden thought buy pri');
    expect($('.overlay--capsule').hidden).toBe(false);
    expect(text('.capsule__eyebrow')).toBe('Listening · timer still running');

    fakeSpeech.say('Sudden thought: buy printer paper');
    expect(text('.capsule__eyebrow')).toBe('Saved to thoughts · timer still running');
    expect(text('.capsule__text')).toBe('“Sudden thought: Buy printer paper”');
    expect($$('.overlay--capsule .capsule__btn').map((b) => b.textContent)).toEqual(['Undo', 'Edit']);
    expect($('.thought--new').textContent).toBe('Buy printer paperNew · just parked');
    expect(state().timer.paused).toBe(false);
    expect(state().log.find((e) => e.type === 'command')).toMatchObject({ name: 'parkThought', source: 'voice' });

    vi.advanceTimersByTime(4100);
    expect($('.overlay--capsule').hidden).toBe(true);
  });

  it('Undo removes the thought; Edit opens it in the text field', async () => {
    await app.voice.enable();
    startFromForm({ task: 'Voice' });
    fakeSpeech.say('sudden thought buy printer paper');
    $$('.overlay--capsule .capsule__btn')[0].click();
    expect(state().thoughts).toEqual([]);

    fakeSpeech.say('sudden thought buy printer papers');
    $$('.overlay--capsule .capsule__btn')[1].click();
    const input = $('.capsule__input');
    expect(input.value).toBe('Buy printer papers');
    input.value = 'Buy printer paper';
    $('.capsule--field').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(state().thoughts.map((t) => t.text)).toEqual(['Buy printer paper']);
  });

  it('"add five minutes" extends the sprint and says so', async () => {
    await app.voice.enable();
    startFromForm({ task: 'Voice' });
    fakeSpeech.say('add five minutes');
    expect(text('.ring__time')).toBe('30:00');
    expect(text('.toast')).toBe('Heard “add 5 minutes”: added 5 minutes');
  });

  it('"start 50-minute sprint" starts a session from Start Session', async () => {
    await app.voice.enable();
    fakeSpeech.say('Start fifty minute sprint');
    expect(document.documentElement.dataset.screen).toBe('focus');
    expect(text('.ring__time')).toBe('50:00');
  });

  it('a phrase that does not apply still gives feedback', async () => {
    await app.voice.enable();
    fakeSpeech.say('add 5 minutes');
    expect(text('.toast')).toBe('Heard “add 5 minutes”. Start a session first.');
  });

  it('no speech recognition: Mic chip says off and nothing breaks', async () => {
    delete window.webkitSpeechRecognition;
    await app.voice.enable();
    expect(state().devices.mic).toBe('unsupported');
    startFromForm({ task: 'Still fine' });
    expect(text('.ring__time')).toBe('25:00');
  });
});
