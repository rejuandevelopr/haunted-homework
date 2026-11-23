import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOSS_PHASES, bossSegmentsLeft, crackStageOf, phaseOf } from './boss';
import { applyAnswer, enterNextZone, startRun, typesForNextPick, type ProgressOutcome } from './progress';
import { LEVEL_ZONES, ZONES } from './zones';

const LAST = LEVEL_ZONES.length - 1;

describe('zone progress properties', () => {
  // Feature: hollowmere-gameplay, Property 9: Zone progress counts quota answers and picks the right filter
  // **Validates: Requirements 7.3, 9.11, 12.4, 13.1, 14.1, 15.1, 16.2, 16.5, 16.7**
  it('counts quota answers, reports the right outcome and picks the right type filter', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 60 }), (answers) => {
        let p = startRun();
        // Independent model of the same run.
        let zone = 0;
        let inZone = 0;
        let completedQuotas = 0;
        let done = false;

        for (const correct of answers) {
          const quota = ZONES[zone]?.quota ?? 0;
          const meets = !done && correct && inZone + 1 === quota;

          // The filter for the pick that follows this answer.
          const expectedTypes = meets && zone < LAST ? LEVEL_ZONES[zone + 1]?.types : ZONES[zone]?.types;
          expect(typesForNextPick(p, correct)).toEqual(expectedTypes);

          const step = applyAnswer(p, correct);
          p = step.progress;

          let expectedOutcome: ProgressOutcome = 'none';
          if (!done && correct) {
            inZone += 1;
            expectedOutcome = 'counted';
            if (meets) expectedOutcome = zone < LAST ? 'zoneComplete' : 'levelComplete';
          }
          expect(step.outcome).toBe(expectedOutcome);

          if (expectedOutcome === 'levelComplete') done = true;

          expect(p.zoneIndex).toBe(zone);
          expect(p.correctInZone).toBe(inZone);
          expect(p.correctInZone).toBeLessThanOrEqual(quota);
          expect(p.quotaAnswers).toBe(completedQuotas + inZone);
          expect(p.levelComplete).toBe(done);

          // The boss phase is correctInZone + 1 in the Bell Tower, `defeated` once the third is broken.
          if (zone === 3) {
            expect(phaseOf(p)).toBe(inZone >= BOSS_PHASES ? 'defeated' : inZone + 1);
            expect(crackStageOf(p)).toBe(inZone);
            expect(bossSegmentsLeft(p)).toBe(BOSS_PHASES - inZone);
          } else {
            expect(bossSegmentsLeft(p)).toBeNull();
          }

          if (expectedOutcome === 'zoneComplete') {
            p = enterNextZone(p);
            completedQuotas += quota;
            zone += 1;
            inZone = 0;
            expect(p.zoneIndex).toBe(zone);
            expect(p.correctInZone).toBe(0);
            expect(p.quotaAnswers).toBe(completedQuotas);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 9: Zone progress counts quota answers and picks the right filter
  // **Validates: Requirements 7.3, 9.11, 12.4, 13.1, 14.1, 15.1, 16.2, 16.5, 16.7**
  it('never counts more than the sum of the quotas of the listed zones, however many answers come in', () => {
    const listedQuota = LEVEL_ZONES.reduce((sum, z) => sum + z.quota, 0);
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 80 }), (answers) => {
        let p = startRun();
        for (const correct of answers) {
          const step = applyAnswer(p, correct);
          p = step.outcome === 'zoneComplete' ? enterNextZone(step.progress) : step.progress;
        }
        expect(p.quotaAnswers).toBeLessThanOrEqual(listedQuota);
        expect(p.quotaAnswers).toBe(Math.min(listedQuota, answers.filter(Boolean).length));
      }),
      { numRuns: 100 },
    );
  });
});
