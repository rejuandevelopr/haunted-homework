import { validatePack, type AnswerResponse, type Question, type QuestionPack } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import { parseSeedParam } from '../debug/devTools';
import { randomSeed, SessionHost, type RandomSource } from './SessionHost';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const showcase: QuestionPack = validated.pack;

/** A response that is right for any question type. */
function rightAnswer(question: Question): AnswerResponse {
  switch (question.type) {
    case 'multipleChoice':
      return question.correctIndex;
    case 'numeric':
      return String(question.answer);
    case 'order':
      return question.correctOrder;
    case 'match':
      return Object.fromEntries(question.pairs.map((p) => [p.left, p.right]));
  }
}

describe('SessionHost', () => {
  it('has no state before start', () => {
    const host = new SessionHost();
    expect(host.started).toBe(false);
    expect(host.lastEntry).toBeNull();
    expect(() => host.state).toThrow();
    expect(() => host.answer(0, ['multipleChoice'])).toThrow();
    expect(() => host.resetStreak()).toThrow();
  });

  it('starts at difficulty 1 with repeat rounds, no answer cap and the zone types for the first question', () => {
    const host = new SessionHost();
    host.start(showcase, 7, ['multipleChoice']);
    const state = host.state;
    expect(host.started).toBe(true);
    expect(state.status).toBe('active');
    expect(state.difficulty.level).toBe(1);
    expect(state.repeatRounds).toBe(true);
    expect(state.maxQuestions).toBeNull();
    expect(state.round).toBe(1);
    expect(state.current?.question.type).toBe('multipleChoice');
  });

  it('is repeatable: the same seed gives the same first question', () => {
    const a = new SessionHost();
    const b = new SessionHost();
    a.start(showcase, 123, ['multipleChoice']);
    b.start(showcase, 123, ['multipleChoice']);
    expect(a.state.current?.question.id).toBe(b.state.current?.question.id);
  });

  it('answer returns the log entry the kit appended, with score and streak from the session', () => {
    const host = new SessionHost();
    host.start(showcase, 1, ['multipleChoice']);
    const question = host.state.current?.question;
    if (!question) throw new Error('no current question');
    const entry = host.answer(rightAnswer(question), ['multipleChoice']);
    expect(entry).toBe(host.lastEntry);
    expect(entry.questionId).toBe(question.id);
    expect(entry.correct).toBe(true);
    expect(host.state.log).toHaveLength(1);
    expect(host.state.score).toBe(entry.scoreAfter);
    expect(host.state.streak).toBe(1);
  });

  it('resetStreak sets the streak to 0 and writes no log entry', () => {
    const host = new SessionHost();
    host.start(showcase, 1, ['multipleChoice']);
    const question = host.state.current?.question;
    if (!question) throw new Error('no current question');
    host.answer(rightAnswer(question), ['multipleChoice']);
    const before = host.state;
    expect(before.streak).toBe(1);
    host.resetStreak();
    expect(host.state.streak).toBe(0);
    expect(host.state.score).toBe(before.score);
    expect(host.state.longestStreak).toBe(before.longestStreak);
    expect(host.state.log).toBe(before.log);
  });

  it('keeps going past the end of the pack with a new round, so a short pack fills the level', () => {
    const host = new SessionHost();
    host.start(showcase, 5, ['multipleChoice']);
    for (let i = 0; i < showcase.questions.length * 2 + 3; i += 1) {
      const question = host.state.current?.question;
      if (!question) throw new Error('the session finished');
      host.answer(rightAnswer(question), ['multipleChoice', 'numeric', 'order', 'match']);
    }
    expect(host.state.status).toBe('active');
    expect(host.state.round).toBeGreaterThanOrEqual(2);
  });

  it('start replaces the session and clears the log', () => {
    const host = new SessionHost();
    host.start(showcase, 1, ['multipleChoice']);
    const question = host.state.current?.question;
    if (!question) throw new Error('no current question');
    host.answer(rightAnswer(question), ['multipleChoice']);
    host.start(showcase, 2, ['multipleChoice']);
    expect(host.state.log).toHaveLength(0);
    expect(host.state.score).toBe(0);
    expect(host.lastEntry).toBeNull();
  });
});

describe('randomSeed', () => {
  it('takes the seed from the random source as an unsigned 32 bit integer', () => {
    const source: RandomSource = {
      getRandomValues: ((array: Uint32Array) => {
        array[0] = 0xfedcba98;
        return array;
      }) as RandomSource['getRandomValues'],
    };
    expect(randomSeed(source)).toBe(0xfedcba98);
  });

  it('works with the real crypto object', () => {
    const seed = randomSeed();
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThanOrEqual(0xffffffff);
  });
});

describe('parseSeedParam (dev only ?seed=)', () => {
  it('accepts whole numbers from 0 to 4294967295', () => {
    expect(parseSeedParam('0')).toBe(0);
    expect(parseSeedParam('42')).toBe(42);
    expect(parseSeedParam('4294967295')).toBe(4294967295);
  });

  it('rejects anything else', () => {
    for (const bad of [null, '', '-1', '1.5', 'abc', '4294967296', '99999999999', ' 5', '5 ', '1e3']) {
      expect(parseSeedParam(bad), String(bad)).toBeNull();
    }
  });
});
