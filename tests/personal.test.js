// @vitest-environment jsdom
/**
 * Final report details: palm-hold time chosen by the user (Table 7, 6.5f)
 * and compact mode opening when the user switches tab (Table 4).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createOpenPalm } from '../src/input/hand/detectors.js';
import { prefsFrom } from '../src/core/persistence.js';
import { formatHold } from '../src/core/display.js';
import { sequence } from '../src/input/hand/handShape.js';
import { returningStorage, mountDom, startFromForm, $, $$, text } from './helpers.js';

describe('palm-hold time', () => {
  it('the detector uses the current hold time', () => {
    let ms = 1500;
    const d = createOpenPalm({ getHoldMs: () => ms });
    expect(sequence({ t1: 1100 }).some((f) => d.update(f).fired)).toBe(false);
    ms = 700;
    const d2 = createOpenPalm({ getHoldMs: () => ms });
    expect(sequence({ t1: 800 }).some((f) => d2.update(f).fired)).toBe(true);
  });

  it('formats as on the hint bar', () => {
    expect(formatHold(1000)).toBe('1 s');
    expect(formatHold(1500)).toBe('1.5 s');
    expect(formatHold(700)).toBe('0.7 s');
  });

  describe('in the app', () => {
    let app;
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      mountDom();
      app = createApp(document, { storage: returningStorage(), devices: false });
    });
    afterEach(() => {
      app.destroy();
      vi.useRealTimers();
    });

    it('is chosen in the tutorial, saved, and shown in the hint bar and gesture guide', () => {
      app.bus.dispatch('replayTutorial', {}, { source: 'menu' });
      const radios = $$('input[name=palmHold]');
      expect(radios.map((r) => r.value)).toEqual(['700', '1000', '1500']);
      expect(radios[1].checked).toBe(true);
      radios[2].click();
      expect(app.store.getState().view.palmHoldMs).toBe(1500);
      expect(prefsFrom(app.store.getState()).view.palmHoldMs).toBe(1500);
      app.signals.emit({ type: 'swipe' }); // palm is the next step
      expect(text('.tut__do-hint')).toMatch(/still for 1.5 s/);

      app.bus.dispatch('setPalmHold', { ms: 42 });
      expect(app.store.getState().view.palmHoldMs).toBe(1500);

      app.bus.dispatch('finishTutorial', {}, { source: 'pointer' });
      startFromForm({ task: 'Hold' });
      expect($('.hintbar').textContent).toMatch(/Hold palm 1.5 s · pause/);
      app.bus.dispatch('gestureGuide', {}, { source: 'key' });
      expect(document.body.textContent).toMatch(/Hold an open palm for 1.5 s/);
    });
  });
});

describe('compact mode on tab switch (Chrome automatic picture-in-picture)', () => {
  let app;
  let handlers;
  let requests;
  beforeEach(() => {
    mountDom();
    handlers = {};
    requests = 0;
    Object.defineProperty(window.navigator, 'mediaSession', {
      configurable: true,
      value: { setActionHandler: (name, fn) => { handlers[name] = fn; } },
    });
    window.documentPictureInPicture = {
      requestWindow: () => {
        requests += 1;
        return Promise.reject(new Error('test'));
      },
    };
    app = createApp(document, { storage: returningStorage(), devices: false });
  });
  afterEach(() => {
    app.destroy();
    delete window.navigator.mediaSession;
    delete window.documentPictureInPicture;
  });

  it('registers the handler only while a session is on the focus screen', () => {
    expect(handlers.enterpictureinpicture ?? null).toBe(null);
    startFromForm({ task: 'Auto' });
    expect(typeof handlers.enterpictureinpicture).toBe('function');
    handlers.enterpictureinpicture();
    expect(requests).toBe(1);
    app.bus.dispatch('endSession', { confirmed: true }, { source: 'menu' });
    expect(handlers.enterpictureinpicture).toBe(null);
  });
});
