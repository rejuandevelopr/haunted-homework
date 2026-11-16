import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import fractionsJson from './fixtures/fractions-grade5.json';
import { checkAnswer } from '../src/engine/checkAnswer';
import type { MultipleChoiceQuestion, QuestionPack } from '../src/schema/pack';
import { normaliseText } from '../src/validate/rules/helpers';
import { validatePack } from '../src/validate/validatePack';

const RUNS = { numRuns: 300 };

const WORDS = ['river', 'apple', 'cloud', 'stone', 'garden', 'window', 'planet', 'forest'];

/** Option text: a plain word or a fraction (so equivalent forms such as 1/2 and 2/4 are in play). */
const optionText = fc.oneof(
  fc.constantFrom(...WORDS),
  fc.tuple(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 1, max: 30 })).map(([n, d]) => `${n}/${d}`),
);

/** A multiple choice question whose options are distinct after normalisation. */
const mcQuestion: fc.Arbitrary<MultipleChoiceQuestion> = fc
  .uniqueArray(optionText, { minLength: 3, maxLength: 5, selector: normaliseText })
  .chain((options) =>
    fc.nat({ max: options.length - 1 }).map((correctIndex) => {
      const distractorReasons: Record<string, string> = {};
      options.forEach((_, i) => {
        if (i !== correctIndex) distractorReasons[String(i)] = `Option ${i} is a common mix up.`;
      });
      const question: MultipleChoiceQuestion = {
        id: 'generated',
        type: 'multipleChoice',
        difficulty: 2,
        skillTag: 'generated',
        prompt: 'Which one is right?',
        explanation: 'This one is right.',
        options,
        correctIndex,
        distractorReasons,
      };
      return question;
    }),
  );

/** Put a generated question into the fractions fixture so the real validator can vouch for it. */
function validate(question: MultipleChoiceQuestion) {
  const pack = structuredClone(fractionsJson) as unknown as QuestionPack;
  pack.questions[0] = question;
  return validatePack(pack);
}

describe('checkAnswer properties', () => {
  /**
   * Property: a valid multiple choice question has exactly one option where checkAnswer is correct,
   * and every wrong option returns its own distractor reason.
   * **Validates: Requirements 3**
   */
  it('a valid multiple choice question has exactly one correct option', () => {
    fc.assert(
      fc.property(mcQuestion, (question) => {
        expect(validate(question).ok).toBe(true);
        const results = question.options.map((_, i) => checkAnswer(question, i));
        const correctIndexes = results.flatMap((r, i) => (r.correct ? [i] : []));
        expect(correctIndexes).toEqual([question.correctIndex]);
        results.forEach((r, i) => {
          if (i !== question.correctIndex) expect(r.feedback).toBe(question.distractorReasons[String(i)]);
        });
      }),
      RUNS,
    );
  });
});
