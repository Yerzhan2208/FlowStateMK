/**
 * Replays real landmark recordings from tests/fixtures/landmarks/*.json
 * (made with the Record button on /debug.html). Each file has a label that
 * says what the classifiers must (or must not) recognise.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOpenPalm, createSwipe, createWristVolume } from '../src/input/hand/detectors.js';
import { isFist } from '../src/input/hand/landmarks.js';
import { config } from '../src/config.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'landmarks');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];

function replay(frames) {
  const palm = createOpenPalm(config.gestures.openPalm);
  const swipe = createSwipe(config.gestures.swipe);
  const volume = createWristVolume({ ...config.gestures.wristVolume, getVolume: () => 50 });
  const seen = { palm: 0, swipes: [], volumeActive: false, fistFrames: 0, handFrames: 0 };
  for (const f of frames) {
    const t = f?.t ?? 0;
    const v = volume.update(f, t);
    if (v.phase === 'active') seen.volumeActive = true;
    const busy = v.phase === 'active' || v.phase === 'arming';
    if (!busy) {
      if (palm.update(f).fired) seen.palm++;
      const s = swipe.update(f);
      if (s.fired) seen.swipes.push(s.direction);
    }
    if (f) {
      seen.handFrames++;
      if (isFist(f.kp)) seen.fistFrames++;
    }
  }
  return seen;
}

describe('recorded landmark fixtures', () => {
  if (!files.length) {
    it.skip('no recordings yet: record some on /debug.html', () => {});
    return;
  }
  for (const file of files) {
    const data = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    it(`${file} (${data.label})`, () => {
      const seen = replay(data.frames);
      switch (data.label) {
        case 'openPalm':
          expect(seen.palm).toBeGreaterThanOrEqual(1);
          break;
        case 'swipeLeft':
        case 'swipeRight':
          expect(seen.swipes).toContain(data.label === 'swipeLeft' ? 'left' : 'right');
          break;
        case 'raiseSide':
          expect(seen.volumeActive).toBe(true);
          break;
        case 'fist':
          expect(seen.fistFrames / Math.max(1, seen.handFrames)).toBeGreaterThan(0.6);
          expect(seen.palm).toBe(0);
          break;
        default: // typing, none: no false triggers
          expect(seen.palm).toBe(0);
          expect(seen.swipes).toEqual([]);
          expect(seen.volumeActive).toBe(false);
      }
    });
  }
});
