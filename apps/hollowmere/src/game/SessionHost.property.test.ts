import {
  checkAnswer,
  QUESTION_TYPES,
  validatePack,
  type AnswerResponse,
  type Question,
  type QuestionPack,
  type QuestionType,
} from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import { SessionHost } from './SessionHost';

const showcase = validatePack(showcaseJson);
if (!showcase.ok) throw new Error('the showcase pack must be valid');

/** The showcase pack, or a validated subset of its questions (a generated pack of any size). */
const arbPack: fc.Arbitrary<QuestionPack> = fc.oneof(
  fc.constant(showcase.pack),
  fc
    .shuffledSubarray(showcase.pack.questions, { minLength: 1 })
    .map((questions) => validatePack({ ...showcase.pack, questions }))
    .filter((result) => result.ok)
    .map((result) => {
      if (!result.ok) throw new Error('unreachable');
      return result.pack;
    }),
);

type ResponseKind = 'right' | 'wrong' | 'malformed';

/** A response of the question's shape that is right, wrong, or of the wrong shape altogether. */
function responseFor(question: Question, kind: ResponseKind, noise: unknown): AnswerResponse {
  if (kind === 'malformed') return noise as AnswerResponse;
  const right = kind === 'right';
  switch (question.type) {
    case 'multipleChoice':
      return right ? question.correctIndex : (question.correctIndex + 1) % question.options.length;
    case 'numeric':
      return right ? String(question.answer) : 'not a number';
    case 'order':
      return right ? question.correctOrder : [...question.correctOrder].reverse().concat(99);
    case 'match':
      return right ? Object.fromEntries(question.pairs.map((p) => [p.left, p.right])) : {};
  }
}

const arbNoise = fc.oneof(
  fc.integer({ min: -5, max: 50 }),
  fc.string(),
  fc.array(fc.integer({ min: 0, max: 9 }), { maxLength: 9 }),
  fc.dictionary(fc.string(), fc.string()),
);

const arbSteps = fc.array(
  fc.record({
    kind: fc.constantFrom<ResponseKind>('right', 'wrong', 'malformed'),
    noise: arbNoise,
    types: fc.subarray<QuestionType>([...QUESTION_TYPES]),
  }),
  { minLength: 1, maxLength: 40 },
);

describe('SessionHost properties', () => {
  // Feature: hollowmere-gameplay, Property 7: The correctness preview agrees with the session
  // **Validates: Requirements 1.4, 7.1**
  it('checkAnswer(question, response).correct equals the correct field of the log entry SessionHost.answer appends', () => {
    fc.assert(
      fc.property(arbPack, fc.nat({ max: 0xffffffff }), arbSteps, (pack, seed, steps) => {
        const host = new SessionHost();
        host.start(pack, seed, ['multipleChoice']);
        for (const step of steps) {
          const question = host.state.current?.question;
          if (!question) throw new Error('the session finished');
          const response = responseFor(question, step.kind, step.noise);
          const preview = checkAnswer(question, response);
          const entry = host.answer(response, step.types);
          expect(entry.correct).toBe(preview.correct);
          expect(entry.questionId).toBe(question.id);
          expect(entry.feedback).toBe(preview.feedback);
          expect(host.lastEntry).toBe(entry);
        }
        expect(host.state.log).toHaveLength(steps.length);
      }),
      { numRuns: 150 },
    );
  });
});
