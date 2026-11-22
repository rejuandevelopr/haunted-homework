import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { rightOrderFor } from './spiritOrder';

describe('rightOrderFor', () => {
  it('gives an empty list for no pairs or a size that is not a whole number', () => {
    expect(rightOrderFor(1, 0)).toEqual([]);
    expect(rightOrderFor(1, -2)).toEqual([]);
    expect(rightOrderFor(1, 2.5)).toEqual([]);
  });

  it('gives the one pair its own place', () => {
    expect(rightOrderFor(5, 1)).toEqual([0]);
  });

  it('is repeatable for the same seed and differs between seeds', () => {
    expect(rightOrderFor(42, 6)).toEqual(rightOrderFor(42, 6));
    const seen = new Set<string>();
    for (let seed = 0; seed < 20; seed += 1) seen.add(rightOrderFor(seed, 6).join(','));
    expect(seen.size).toBeGreaterThan(5);
  });

  // Feature: hollowmere-gameplay, Property 25: Spirit chains form a one to one binding
  // Validates: Requirements 9.5 (the right spirits stand in a shuffled order)
  it('is a permutation of the pair indices and never the identity for two or more pairs', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), fc.integer({ min: 2, max: 8 }), (seed, n) => {
        const order = rightOrderFor(seed, n);
        expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
        expect(order.every((value, i) => value === i)).toBe(false);
      }),
      { numRuns: 200 },
    );
  });
});
