import { skillStatus, type LearningReport, type SkillReport, type WeakSkill } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildResultsModel, NOTHING_TO_REVISE, STATUS_LABELS } from './resultsModel';

/** One skill with consistent counts: attempts 1 to 12, correct 0 to attempts, status from the kit rule. */
const arbSkill: fc.Arbitrary<SkillReport> = fc
  .record({
    skillTag: fc.string({ minLength: 1, maxLength: 20 }),
    attempts: fc.integer({ min: 1, max: 12 }),
    correctFraction: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .map(({ skillTag, attempts, correctFraction }) => {
    const correct = Math.round(correctFraction * attempts);
    return { skillTag, attempts, correct, accuracy: correct / attempts, status: skillStatus(attempts, correct) };
  });

/** Any learning report: totals with `accuracy = correct / answered`, a skill list, and up to 3 weak skills with tips. */
const arbReport: fc.Arbitrary<LearningReport> = fc
  .record({
    answered: fc.integer({ min: 0, max: 300 }),
    correctFraction: fc.double({ min: 0, max: 1, noNaN: true }),
    score: fc.nat({ max: 1_000_000 }),
    longestStreak: fc.nat({ max: 300 }),
    skills: fc.array(arbSkill, { maxLength: 8 }),
    tips: fc.array(fc.string({ minLength: 1, maxLength: 60 }), { minLength: 3, maxLength: 3 }),
    packTitle: fc.string({ maxLength: 20 }),
  })
  .map(({ answered, correctFraction, score, longestStreak, skills, tips, packTitle }) => {
    const correct = Math.round(correctFraction * answered);
    const weakest: WeakSkill[] = skills.slice(0, 3).map((skill, i) => ({ ...skill, tip: tips[i] ?? 'tip' }));
    return {
      packId: 'p',
      packTitle,
      topic: 't',
      finished: false,
      answered,
      correct,
      accuracy: answered === 0 ? 0 : correct / answered,
      score,
      longestStreak,
      skills,
      weakest,
    };
  });

describe('results model properties', () => {
  // Feature: hollowmere-gameplay, Property 30: Results show stars that agree with the accuracy
  // **Validates: Requirements 18.2, 18.3, 18.4**
  it('shows a whole percent, stars that agree with it, every skill with its label and every weak skill with its tip', () => {
    fc.assert(
      fc.property(arbReport, (report) => {
        const model = buildResultsModel(report, { seanceUrl: '', remotePackId: null });

        // The percent is a whole number from 0 to 100.
        expect(Number.isInteger(model.accuracyPercent)).toBe(true);
        expect(model.accuracyPercent).toBeGreaterThanOrEqual(0);
        expect(model.accuracyPercent).toBeLessThanOrEqual(100);

        // 3 stars at 0.9 or more, 2 stars from 0.7 up to 0.9, 1 star otherwise.
        const expectedStars = report.accuracy >= 0.9 ? 3 : report.accuracy >= 0.7 ? 2 : 1;
        expect(model.stars).toBe(expectedStars);
        // What the player reads agrees with the stars.
        if (model.accuracyPercent >= 90) expect(model.stars).toBe(3);
        if (model.accuracyPercent >= 70 && model.accuracyPercent < 90) expect(model.stars).toBe(2);
        if (model.accuracyPercent < 70) expect(model.stars).toBe(1);

        // The other numbers are the report's.
        expect(model.longestStreak).toBe(report.longestStreak);
        expect(Number(model.score.replace(/,/g, ''))).toBe(report.score);

        // Every skill, in order, with the label of its status.
        expect(model.skills).toHaveLength(report.skills.length);
        report.skills.forEach((skill, i) => {
          expect(model.skills[i]).toEqual({
            skillTag: skill.skillTag,
            status: skill.status,
            label: STATUS_LABELS[skill.status],
          });
          expect(['Mastered', 'Practising', 'Needs help']).toContain(model.skills[i]?.label);
        });

        // Every weakest skill under 80 percent with its tip, and none at 80 percent or more.
        const expectedWeak = report.weakest
          .filter((skill) => skill.correct / skill.attempts < 0.8)
          .map((skill) => ({ skillTag: skill.skillTag, tip: skill.tip }));
        expect(model.weakest).toEqual(expectedWeak);
        expect(model.nothingToRevise).toBe(expectedWeak.length === 0 ? NOTHING_TO_REVISE : null);
      }),
      { numRuns: 200 },
    );
  });
});
