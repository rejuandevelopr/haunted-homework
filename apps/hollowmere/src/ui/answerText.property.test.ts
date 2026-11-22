import { checkAnswer, type AnswerResponse, type Question } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildCardContent, correctAnswerText, RIGHT_ANSWER_PREFIX } from './answerText';

// Texts carry a marker word of their own and end in "~", a character the body never has. So one text can
// never be a part of another text by accident ("item-ab~" is not inside "item-abc~").
const word = (marker: string): fc.Arbitrary<string> =>
  fc.stringMatching(/^[a-z0-9]{3,12}$/).map((s) => marker + '-' + s + '~');

const base = fc.record({
  id: word('id'),
  difficulty: fc.integer({ min: 1, max: 5 }),
  skillTag: word('skill'),
  prompt: word('prompt'),
  explanation: word('explain'),
});

const multipleChoice: fc.Arbitrary<Question> = fc
  .tuple(base, fc.integer({ min: 3, max: 5 }))
  .chain(([b, count]) =>
    fc
      .tuple(fc.uniqueArray(word('option'), { minLength: count, maxLength: count }), fc.integer({ min: 0, max: count - 1 }))
      .map(([options, correctIndex]) => {
        const distractorReasons: Record<string, string> = {};
        options.forEach((_, i) => {
          if (i !== correctIndex) distractorReasons[String(i)] = 'reason-' + String(i) + '-' + b.id;
        });
        return { ...b, type: 'multipleChoice' as const, options, correctIndex, distractorReasons };
      }),
  );

const numeric: fc.Arbitrary<Question> = fc
  .tuple(base, fc.oneof(fc.integer({ min: 1, max: 99 }).map((n) => String(n) + '/100'), fc.integer({ min: 1, max: 999 })))
  .map(([b, answer]) => ({ ...b, type: 'numeric' as const, answer, tolerance: 0 }));

const order: fc.Arbitrary<Question> = fc.tuple(base, fc.integer({ min: 2, max: 6 })).chain(([b, count]) =>
  fc
    .tuple(
      fc.uniqueArray(word('item'), { minLength: count, maxLength: count }),
      fc.shuffledSubarray(Array.from({ length: count }, (_, i) => i), { minLength: count, maxLength: count }),
    )
    .map(([items, correctOrder]) => ({ ...b, type: 'order' as const, items, correctOrder })),
);

const match: fc.Arbitrary<Question> = fc.tuple(base, fc.integer({ min: 2, max: 6 })).chain(([b, count]) =>
  fc
    .tuple(
      fc.uniqueArray(word('left'), { minLength: count, maxLength: count }),
      fc.uniqueArray(word('right'), { minLength: count, maxLength: count }),
    )
    .map(([lefts, rights]) => ({
      ...b,
      type: 'match' as const,
      pairs: lefts.map((left, i) => ({ left, right: rights[i] as string })),
    })),
);

/** Responses of the right shape for a question, most of them wrong. */
function responsesFor(question: Question): fc.Arbitrary<AnswerResponse> {
  switch (question.type) {
    case 'multipleChoice':
      return fc.integer({ min: 0, max: question.options.length - 1 });
    case 'numeric':
      return fc.oneof(fc.constant('0'), fc.integer({ min: -50, max: 0 }), fc.stringMatching(/^[a-z]{1,4}$/));
    case 'order':
      return fc.array(fc.integer({ min: 0, max: question.items.length - 1 }), { maxLength: question.items.length });
    case 'match':
      return fc.dictionary(fc.stringMatching(/^[a-z]{1,4}$/), fc.stringMatching(/^[a-z]{1,4}$/), { maxKeys: 3 });
  }
}

/** A question and a response the kit marks wrong. */
const wrongAnswer: fc.Arbitrary<{ question: Question; response: AnswerResponse }> = fc
  .oneof(multipleChoice, numeric, order, match)
  .chain((question) =>
    responsesFor(question)
      .map((response) => ({ question, response }))
      .filter((x) => !checkAnswer(x.question, x.response).correct),
  );

function occurrences(text: string, part: string): number {
  return text.split(part).length - 1;
}

describe('explanation card content', () => {
  // Feature: hollowmere-gameplay, Property 29: The explanation card teaches the right answer
  /** **Validates: Requirements 8.3, 8.10** */
  it('holds the kit feedback, the explanation once and the right answer, for any wrong response of any type', () => {
    fc.assert(
      fc.property(wrongAnswer, ({ question, response }) => {
        const feedback = checkAnswer(question, response).feedback;
        const content = buildCardContent(question, feedback);
        const shown = [content.feedback, content.explanation ?? '', content.rightAnswer].join('\n');

        // The kit feedback for this response, unchanged.
        expect(content.feedback).toBe(feedback);
        // The question explanation, once: as feedback, or as its own line, never both.
        expect(occurrences(shown, question.explanation)).toBe(1);
        // The right answer, named in words.
        expect(content.rightAnswer).toBe(RIGHT_ANSWER_PREFIX + correctAnswerText(question));
        switch (question.type) {
          case 'multipleChoice':
            expect(content.rightAnswer).toContain(question.options[question.correctIndex] as string);
            break;
          case 'numeric':
            expect(content.rightAnswer).toContain(String(question.answer));
            break;
          case 'order': {
            // Exact text, not a search for each item: it holds the items in the right order, and it
            // does not depend on the items being distinct (the kit checks order by index).
            const names = question.correctOrder.map((i) => question.items[i] as string);
            expect(content.rightAnswer).toBe(RIGHT_ANSWER_PREFIX + names.join(', then '));
            break;
          }
          case 'match':
            for (const pair of question.pairs) {
              expect(content.rightAnswer).toContain(pair.left + ' goes with ' + pair.right);
            }
            break;
        }
      }),
      { numRuns: 200 },
    );
    // The generators build whole questions, so a run under a busy parallel suite can pass 5 seconds.
  }, 30_000);
});
