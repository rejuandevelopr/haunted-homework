import fc from 'fast-check';
import { createSession, next } from '../../src/engine/session';
import type { SessionOptions, SessionState } from '../../src/engine/session';
import type { AnswerResponse } from '../../src/engine/checkAnswer';
import { QUESTION_TYPES } from '../../src/schema/pack';
import type { Question, QuestionPack, QuestionType } from '../../src/schema/pack';

/** Build a pack of multiple choice questions, one per given difficulty. Ids are q0, q1, ... */
export function makePack(difficulties: readonly number[]): QuestionPack {
  return {
    id: 'test-pack',
    title: 'Test pack',
    subject: 'other',
    gradeBand: '5-6',
    topic: 'testing',
    sources: [],
    questions: difficulties.map((difficulty, i) => ({
      id: `q${i}`,
      type: 'multipleChoice' as const,
      difficulty,
      skillTag: `skill${i % 3}`,
      prompt: `Question ${i}?`,
      explanation: 'Because.',
      options: ['right', 'wrong one', 'wrong two'],
      correctIndex: 0,
      distractorReasons: { '1': 'Not this.', '2': 'Not that.' },
    })),
  };
}

/** A response that is right (or wrong) for any question type. */
export function answerFor(question: Question, correct: boolean): AnswerResponse {
  switch (question.type) {
    case 'multipleChoice':
      return correct ? question.correctIndex : (question.correctIndex + 1) % question.options.length;
    case 'numeric':
      return correct ? question.answer : 'not a number';
    case 'order':
      return correct ? question.correctOrder : [];
    case 'match':
      return correct ? Object.fromEntries(question.pairs.map((p) => [p.left, p.right])) : {};
  }
}

/** One generated question: only its type and difficulty vary, the rest comes from the index. */
export interface QuestionSpec {
  readonly type: QuestionType;
  readonly difficulty: number;
}

/** Build a pack with one question per spec, mixing question types. Ids are q0, q1, ... */
export function makeMixedPack(specs: readonly QuestionSpec[]): QuestionPack {
  return {
    id: 'mixed-pack',
    title: 'Mixed pack',
    subject: 'other',
    gradeBand: '5-6',
    topic: 'testing',
    sources: [],
    questions: specs.map((spec, i): Question => {
      const base = {
        id: `q${i}`,
        difficulty: spec.difficulty,
        skillTag: `skill${i % 3}`,
        prompt: `Question ${i}?`,
        explanation: 'Because.',
      };
      switch (spec.type) {
        case 'multipleChoice':
          return {
            ...base,
            type: 'multipleChoice',
            options: ['right', 'wrong one', 'wrong two'],
            correctIndex: 0,
            distractorReasons: { '1': 'Not this.', '2': 'Not that.' },
          };
        case 'numeric':
          return { ...base, type: 'numeric', answer: i + 1, tolerance: 0 };
        case 'order':
          return { ...base, type: 'order', items: ['first', 'second', 'third'], correctOrder: [2, 0, 1] };
        case 'match':
          return {
            ...base,
            type: 'match',
            pairs: [
              { left: 'cat', right: 'meow' },
              { left: 'dog', right: 'woof' },
            ],
          };
      }
    }),
  };
}

/**
 * Packs of 8 to 16 questions mixing all four question types, with at least 2 difficulty levels.
 * Every generated pack passes `validatePack`.
 */
export const arbPack: fc.Arbitrary<QuestionPack> = fc
  .array(
    fc.record({
      type: fc.constantFrom(...QUESTION_TYPES),
      difficulty: fc.integer({ min: 1, max: 5 }),
    }),
    { minLength: 8, maxLength: 16 },
  )
  .filter((specs) => new Set(specs.map((s) => s.difficulty)).size >= 2)
  .map(makeMixedPack);

/** Answer the current question right or wrong. Throws when the session is finished. */
export function answerCurrent(state: SessionState, correct: boolean, types?: readonly QuestionType[]): SessionState {
  if (state.current === null) throw new Error('Session is finished');
  const response = answerFor(state.current.question, correct);
  return next(state, types === undefined ? { type: 'answer', response } : { type: 'answer', response, types });
}

/**
 * Play a whole session. `answers[i % answers.length]` says whether answer i is right.
 * Returns every state, first state included.
 */
export function playSession(
  pack: QuestionPack,
  options: SessionOptions,
  answers: readonly boolean[],
): SessionState[] {
  let state = createSession(pack, options);
  const states = [state];
  let i = 0;
  while (state.status === 'active') {
    if (i > 10_000) throw new Error('Session did not finish');
    state = answerCurrent(state, answers.length === 0 ? true : (answers[i % answers.length] ?? true));
    states.push(state);
    i++;
  }
  return states;
}
