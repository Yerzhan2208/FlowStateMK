/**
 * Loads ml5 on demand, once. The keyboard-only path never calls this, so it
 * never downloads TensorFlow. Call it only after camera permission is granted.
 */
let ml5Promise = null;

export function loadMl5() {
  if (!ml5Promise) {
    ml5Promise = import('ml5').then((mod) => mod.default ?? mod).catch((err) => {
      ml5Promise = null; // allow a retry
      throw err;
    });
  }
  return ml5Promise;
}
