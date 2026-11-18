import { createSession, next } from '../../src/engine/session';
import type { SessionOptions, SessionState } from '../../src/engine/session';
import type { AnswerResponse } from '../../src/engine/checkAnswer';
import type { Question, QuestionPack } from '../../src/schema/pack';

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

/** Answer the current question right or wrong. Throws when the session is finished. */
export function answerCurrent(state: SessionState, correct: boolean): SessionState {
  if (state.current === null) throw new Error('Session is finished');
  return next(state, { type: 'answer', response: answerFor(state.current.question, correct) });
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
