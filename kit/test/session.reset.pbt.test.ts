import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createSession, next } from '../src/engine/session';
import { answerCurrent, arbPack } from './helpers/sessionHelpers';

describe('session streak reset properties', () => {
  // Feature: hollowmere-gameplay, Property 6: Streak reset changes only the streak
  /**
   * After any sequence of answers, `resetStreak` sets the streak to 0 and leaves every other field
   * unchanged, writes no log entry, and a finished session comes back as the same state.
   *
   * **Validates: Requirements 2.13, 2.14, 2.18**
   */
  it('changes only the streak', () => {
    fc.assert(
      fc.property(
        arbPack,
        fc.integer(),
        fc.boolean(),
        fc.array(fc.boolean(), { maxLength: 40 }),
        (pack, seed, repeatRounds, answers) => {
          let state = createSession(pack, { seed, repeatRounds });
          for (const correct of answers) {
            if (state.status === 'finished') break;
            state = answerCurrent(state, correct);
          }
          const reset = next(state, { type: 'resetStreak' });
          if (state.status === 'finished') {
            expect(reset).toBe(state);
          } else {
            expect(reset.streak).toBe(0);
            expect(reset).toEqual({ ...state, streak: 0 });
            expect(reset.log).toHaveLength(state.log.length);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('changes only the streak on a finished session too', () => {
    fc.assert(
      fc.property(arbPack, fc.integer(), (pack, seed) => {
        let state = createSession(pack, { seed });
        while (state.status === 'active') state = answerCurrent(state, true);
        expect(next(state, { type: 'resetStreak' })).toBe(state);
      }),
      { numRuns: 100 },
    );
  });
});
