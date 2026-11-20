import { describe, expect, it } from 'vitest';
import { accuracyPercent, starsFor } from './stars';

describe('starsFor', () => {
  it('gives 1 star at 0.69, 2 at 0.7 and 0.89, 3 at 0.9', () => {
    expect(starsFor(0.69)).toBe(1);
    expect(starsFor(0.7)).toBe(2);
    expect(starsFor(0.89)).toBe(2);
    expect(starsFor(0.9)).toBe(3);
  });

  it('covers the ends and out of range input', () => {
    expect(starsFor(0)).toBe(1);
    expect(starsFor(1)).toBe(3);
    expect(starsFor(-1)).toBe(1);
    expect(starsFor(2)).toBe(3);
    expect(starsFor(Number.NaN)).toBe(1);
  });
});

describe('accuracyPercent', () => {
  it('rounds down to a whole percent', () => {
    expect(accuracyPercent(0.69)).toBe(69);
    expect(accuracyPercent(0.7)).toBe(70);
    expect(accuracyPercent(0.89)).toBe(89);
    expect(accuracyPercent(0.9)).toBe(90);
    expect(accuracyPercent(0.899)).toBe(89);
    expect(accuracyPercent(2 / 3)).toBe(66);
  });

  it('is not thrown off by floating point error in a ratio', () => {
    expect(accuracyPercent(29 / 50)).toBe(58);
    expect(accuracyPercent(57 / 100)).toBe(57);
  });

  it('clamps to 0 to 100', () => {
    expect(accuracyPercent(-0.5)).toBe(0);
    expect(accuracyPercent(1.5)).toBe(100);
    expect(accuracyPercent(Number.NaN)).toBe(0);
  });

  it('agrees with the stars at the thresholds', () => {
    expect(accuracyPercent(0.9) >= 90).toBe(starsFor(0.9) === 3);
    expect(accuracyPercent(0.89) >= 90).toBe(starsFor(0.89) === 3);
    expect(accuracyPercent(0.7) >= 70).toBe(starsFor(0.7) >= 2);
    expect(accuracyPercent(0.69) >= 70).toBe(starsFor(0.69) >= 2);
  });
});
