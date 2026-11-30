/**
 * Connects the store to the audio engine. Sound follows state only, so a
 * key, a slider drag and the wrist gesture all sound the same.
 */
import { audibleSound, chimeCues } from './cues.js';

export function attachSound(store, engine, { now = () => Date.now(), target = globalThis.window } = {}) {
  // Browsers only allow audio after a user gesture.
  const unlock = () => engine.unlock();
  target?.addEventListener?.('pointerdown', unlock, true);
  target?.addEventListener?.('keydown', unlock, true);

  let prev = store.getState();
  engine.setVolume(prev.sound.volume, prev.sound.muted);
  engine.setSound(audibleSound(prev));

  const unsubscribe = store.subscribe((next) => {
    if (next.sound !== prev.sound) engine.setVolume(next.sound.volume, next.sound.muted);
    engine.setSound(audibleSound(next));
    if (chimeCues(prev, next, next.now ?? now()).length) engine.chime();
    prev = next;
  });

  return () => {
    unsubscribe();
    engine.setSound(null);
    target?.removeEventListener?.('pointerdown', unlock, true);
    target?.removeEventListener?.('keydown', unlock, true);
  };
}
