/**
 * Go-Go style mapping from wrist rise to volume change (report 4.10).
 *
 *   f(R) = 2R                              for R <= 10 cm
 *   f(R) = 20 + 2(R - 10) + 0.6(R - 10)^2  for R > 10 cm
 *
 * f(20) = 100. Small moves near the start are precise; big moves are fast.
 *
 * Decision Q10 (see docs/IMPLEMENTATION_PLAN.md): R is measured from where
 * the hand was raised, so the level must not jump when the overlay opens.
 * The volume therefore starts at its current value V0 and moves by f(|R|)
 * up or down: V = clamp(V0 ± f(|R|), 0, 100).
 */
export function gogo(rCm, linearLimit = 10) {
  const r = Math.max(0, rCm);
  if (r <= linearLimit) return 2 * r;
  const over = r - linearLimit;
  return 2 * linearLimit + 2 * over + 0.6 * over * over;
}

export function volumeFromRise(startVolume, riseCm, linearLimit = 10) {
  const delta = Math.sign(riseCm) * gogo(Math.abs(riseCm), linearLimit);
  return Math.round(Math.min(100, Math.max(0, startVolume + delta)));
}

/** Pixels of wrist rise -> centimetres, using the hand itself as a ruler. */
export function riseCm(startY, y, refPx, refCm) {
  if (!refPx) return 0;
  return ((startY - y) / refPx) * refCm; // image y grows downwards
}
