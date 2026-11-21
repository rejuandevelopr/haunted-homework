import fc from 'fast-check';
import { STREAK_BONUS_FROM as KIT_STREAK_BONUS_FROM } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { STREAK_FILL_MAX, STREAK_MARKER_FILL, streakFill, streakFillPercent } from './hudModel';

// Session streaks are whole numbers of 0 or more. Doubles cover any other non negative value.
const arbStreak: fc.Arbitrary<number> = fc.oneof(
  { weight: 3, arbitrary: fc.integer({ min: 0, max: 4 * STREAK_FILL_MAX }) },
  { weight: 1, arbitrary: fc.nat() },
  { weight: 1, arbitrary: fc.double({ min: 0, max: 1e9, noNaN: true }) },
);

describe('streak meter properties', () => {
  // Feature: hollowmere-gameplay, Property 34: The streak meter fill tracks the session streak
  // **Validates: Requirements 17.4**
  it('the fill stays within 0 and 1, never decreases as the streak grows, is full from STREAK_FILL_MAX, and the marker sits at STREAK_BONUS_FROM / STREAK_FILL_MAX', () => {
    expect(STREAK_MARKER_FILL).toBe(KIT_STREAK_BONUS_FROM / STREAK_FILL_MAX);
    expect(STREAK_MARKER_FILL).toBe(streakFill(KIT_STREAK_BONUS_FROM));

    fc.assert(
      fc.property(arbStreak, arbStreak, (a, b) => {
        const low = Math.min(a, b);
        const high = Math.max(a, b);
        const fillLow = streakFill(low);
        const fillHigh = streakFill(high);

        for (const fill of [fillLow, fillHigh]) {
          expect(fill).toBeGreaterThanOrEqual(0);
          expect(fill).toBeLessThanOrEqual(1);
        }
        expect(fillHigh).toBeGreaterThanOrEqual(fillLow);
        expect(streakFillPercent(high)).toBeGreaterThanOrEqual(streakFillPercent(low));

        if (high >= STREAK_FILL_MAX) {
          expect(fillHigh).toBe(1);
          expect(streakFillPercent(high)).toBe(100);
        } else {
          expect(fillHigh).toBe(high / STREAK_FILL_MAX);
        }
      }),
      { numRuns: 300 },
    );
  });
});
