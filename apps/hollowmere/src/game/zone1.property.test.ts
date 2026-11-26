import { validatePack, type Question, type QuestionPack } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import { applyAnswer, startRun, typesForNextPick } from '../rules/progress';
import { ZONES } from '../rules/zones';
import { SessionHost } from './SessionHost';

const showcase = validatePack(showcaseJson);
if (!showcase.ok) throw new Error('the showcase pack must be valid');
const pack: QuestionPack = showcase.pack;

/** The most wrong answers a Zone 1 run may hold: the showcase has 4 easy multiple choice questions. */
const MAX_WRONG = 3;

/** An answer to a multiple choice question: the right option, or the one after it. */
function answerFor(question: Question, correct: boolean): number {
  if (question.type !== 'multipleChoice') throw new Error(`Zone 1 served a ${question.type} question`);
  return correct ? question.correctIndex : (question.correctIndex + 1) % question.options.length;
}

/**
 * Plays Zone 1 with the kit session, the zone's type filter and the progress rules, until the quota is met.
 * `answers[i]` is whether the i-th answer is right; answers after the list are right. Returns every question
 * the session served while the player was in Zone 1.
 */
function playZone1(seed: number, answers: readonly boolean[]): Question[] {
  const host = new SessionHost();
  host.start(pack, seed, ZONES[0].types);
  let progress = startRun();
  const served: Question[] = [];
  for (let i = 0; progress.correctInZone < ZONES[0].quota; i += 1) {
    if (i > 40) throw new Error('Zone 1 did not end');
    const question = host.state.current?.question;
    if (!question) throw new Error('the session finished');
    served.push(question);
    const correct = answers[i] ?? true;
    const entry = host.answer(answerFor(question, correct), typesForNextPick(progress, correct));
    progress = applyAnswer(progress, entry.correct).progress;
  }
  return served;
}

/** Right and wrong answers in any order, with at most `MAX_WRONG` wrong ones. */
const arbAnswers = fc.array(fc.boolean(), { maxLength: 12 }).map((answers) => {
  let wrong = 0;
  return answers.map((correct) => {
    if (correct) return true;
    wrong += 1;
    return wrong > MAX_WRONG;
  });
});

describe('Zone 1 with the showcase pack', () => {
  it('serves two easy multiple choice questions to a player who answers right (requirement 13.1, 13.2)', () => {
    const served = playZone1(1, []);
    expect(served).toHaveLength(ZONES[0].quota);
    for (const question of served) {
      expect(question.type).toBe('multipleChoice');
      expect(question.difficulty).toBe(1);
    }
  });

  // Feature: hollowmere-gameplay, Property 11: Zone 1 stays easy with the showcase pack
  // **Validates: Requirements 13.2**
  it('every question the session serves in Zone 1 is a multipleChoice question of difficulty 1', () => {
    fc.assert(
      fc.property(fc.nat({ max: 0xffffffff }), arbAnswers, (seed, answers) => {
        const served = playZone1(seed, answers);
        expect(served.length).toBeGreaterThanOrEqual(ZONES[0].quota);
        for (const question of served) {
          expect(question.type).toBe('multipleChoice');
          expect(question.difficulty).toBe(1);
        }
      }),
      { numRuns: 200 },
    );
  });
});
