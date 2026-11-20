// Pure: stars and the percent shown on the results screen (design 3.3).
// No DOM, no three.js.

function clamp01(accuracy: number): number {
  if (!(accuracy > 0)) return 0; // also catches NaN
  return accuracy > 1 ? 1 : accuracy;
}

/**
 * Accuracy as a whole percent, rounded down, so a shown "90%" always means 3 stars and "89%" always means 2.
 * The tiny addend keeps ratios such as 29/50 (0.58 * 100 = 57.99999999999999) from showing one percent too low.
 */
export function accuracyPercent(accuracy: number): number {
  return Math.floor(clamp01(accuracy) * 100 + 1e-9);
}

/** 3 stars from 0.9, 2 stars from 0.7, otherwise 1. */
export function starsFor(accuracy: number): 1 | 2 | 3 {
  const a = clamp01(accuracy);
  if (a >= 0.9) return 3;
  if (a >= 0.7) return 2;
  return 1;
}
