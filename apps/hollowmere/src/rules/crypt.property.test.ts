import type { QuestionType } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CRYPT_PATH, STATION_TYPE, STATIONS_TO_EXIT, applyResult, createCrypt, exitOpen, routeQuestion } from './crypt';
import type { CryptState, StationId } from './crypt';
import { applyAnswer, startRunAt } from './progress';

const QUESTION_TYPES: readonly QuestionType[] = ['multipleChoice', 'numeric', 'order', 'match'];

const stepArb = fc.record({
  type: fc.constantFrom(...QUESTION_TYPES),
  correct: fc.boolean(),
});

function openCount(s: CryptState): number {
  return CRYPT_PATH.filter((id) => s.open[id]).length;
}

function expectedRoute(s: CryptState, type: QuestionType): StationId {
  const own = CRYPT_PATH.find((id) => STATION_TYPE[id] === type);
  if (own !== undefined && !s.open[own]) return own;
  return CRYPT_PATH.find((id) => !s.open[id])!;
}

describe('crypt routing properties', () => {
  // Feature: hollowmere-gameplay, Property 12: Crypt routing always finds a closed station
  // **Validates: Requirements 15.2, 15.3, 15.4, 15.5, 15.6**
  it('routes every question to a closed station and opens the exit exactly at the second correct answer', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 0, maxLength: 40 }), (steps) => {
        let crypt = createCrypt();
        let progress = startRunAt(2);
        expect(exitOpen(crypt)).toBe(false);

        for (const step of steps) {
          // The sequence ends when the exit opens: the zone is complete and the player leaves.
          if (exitOpen(crypt)) break;

          // Fewer than two stations are open, so a closed station exists.
          expect(openCount(crypt)).toBeLessThan(STATIONS_TO_EXIT);
          const station = routeQuestion(crypt, step.type);
          expect(crypt.open[station]).toBe(false);
          expect(station).toBe(expectedRoute(crypt, step.type));

          const before = crypt;
          const beforeOpen = openCount(before);
          crypt = applyResult(crypt, station, step.correct);
          const answer = applyAnswer(progress, step.correct);
          progress = answer.progress;

          if (step.correct) {
            // Exactly the routed station opens, nothing else changes.
            expect(openCount(crypt)).toBe(beforeOpen + 1);
            for (const id of CRYPT_PATH) {
              expect(crypt.open[id]).toBe(id === station ? true : before.open[id]);
            }
          } else {
            // A wrong answer opens nothing.
            expect(crypt).toEqual(before);
          }

          // exitOpen is true exactly when at least two stations are open,
          // and it turns true on the same answer at which the zone progress reports the zone complete:
          // `levelComplete` while the Crypt is the last zone of `LEVEL_ZONES`, `zoneComplete` once the Bell Tower follows.
          expect(exitOpen(crypt)).toBe(openCount(crypt) >= STATIONS_TO_EXIT);
          expect(exitOpen(crypt)).toBe(answer.outcome === 'zoneComplete' || answer.outcome === 'levelComplete');
        }
      }),
      { numRuns: 200 },
    );
  });
});
