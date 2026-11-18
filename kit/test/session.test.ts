import { describe, expect, it } from 'vitest';
import { createDifficulty, updateDifficulty } from '../src/engine/difficulty';
import type { DifficultyState } from '../src/engine/difficulty';
import { nextRandom, randomInt } from '../src/engine/rng';
import { addPoints, pointsForAnswer, pointsForCorrect } from '../src/engine/scoring';
import { createSession, next } from '../src/engine/session';
import fractionsJson from './fixtures/fractions-grade5.json';
import type { QuestionPack } from '../src/schema/pack';
import { answerCurrent, answerFor, makePack, playSession } from './helpers/sessionHelpers';

function run(start: DifficultyState, answers: readonly boolean[]): DifficultyState {
  return answers.reduce(updateDifficulty, start);
}

describe('difficulty', () => {
  it('goes down by 1 after 2 wrong answers in a row', () => {
    expect(run(createDifficulty(3), [false]).level).toBe(3);
    expect(run(createDifficulty(3), [false, false]).level).toBe(2);
  });

  it('goes up by 1 after 3 right answers in a row', () => {
    expect(run(createDifficulty(3), [true, true]).level).toBe(3);
    expect(run(createDifficulty(3), [true, true, true]).level).toBe(4);
  });

  it('a right answer breaks a wrong run and the other way round', () => {
    expect(run(createDifficulty(3), [false, true, false]).level).toBe(3);
    expect(run(createDifficulty(3), [true, true, false, true, true]).level).toBe(3);
  });

  it('never goes below 1 or above 5', () => {
    expect(run(createDifficulty(1), [false, false, false, false]).level).toBe(1);
    expect(run(createDifficulty(5), [true, true, true, true, true, true]).level).toBe(5);
  });

  it('keeps the start level within 1 to 5', () => {
    expect(createDifficulty(0).level).toBe(1);
    expect(createDifficulty(9).level).toBe(5);
    expect(createDifficulty(Number.NaN).level).toBe(1);
  });
});

describe('scoring', () => {
  it('pays 100 per right answer and 150 from a streak of 3', () => {
    expect(pointsForCorrect(1)).toBe(100);
    expect(pointsForCorrect(2)).toBe(100);
    expect(pointsForCorrect(3)).toBe(150);
    expect(pointsForCorrect(10)).toBe(150);
  });

  it('pays nothing for a wrong answer', () => {
    expect(pointsForAnswer(false, 5)).toBe(0);
  });

  it('never makes a score negative', () => {
    expect(addPoints(100, -50)).toBe(100);
    expect(addPoints(-10, 100)).toBe(100);
    expect(addPoints(Number.NaN, Number.NaN)).toBe(0);
  });
});

describe('rng', () => {
  it('gives the same numbers for the same state and stays in [0, 1)', () => {
    const a = nextRandom(42);
    expect(nextRandom(42)).toEqual(a);
    expect(a.value).toBeGreaterThanOrEqual(0);
    expect(a.value).toBeLessThan(1);
  });

  it('draws integers below the bound', () => {
    for (let s = 0; s < 50; s++) {
      const { value } = randomInt(s, 4);
      expect(Number.isInteger(value) && value >= 0 && value < 4).toBe(true);
    }
  });
});

describe('session', () => {
  const pack = makePack([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);

  it('picks the first question closest to the start difficulty', () => {
    const state = createSession(pack, { seed: 1, startDifficulty: 4 });
    expect(state.status).toBe('active');
    expect(state.current?.question.difficulty).toBe(4);
    expect(state.current?.comeback).toBe(false);
  });

  it('lowers the target after 2 wrong answers and raises it after 3 right ones', () => {
    let state = createSession(pack, { seed: 1, startDifficulty: 3 });
    state = answerCurrent(state, false);
    state = answerCurrent(state, false);
    expect(state.difficulty.level).toBe(2);
    state = answerCurrent(state, true);
    state = answerCurrent(state, true);
    state = answerCurrent(state, true);
    expect(state.difficulty.level).toBe(3);
  });

  it('scores 100, 100, then 150 per answer in a streak, and a wrong answer keeps the score', () => {
    let state = createSession(pack, { seed: 1 });
    const scores: number[] = [];
    for (const ok of [true, true, true, true, false]) {
      state = answerCurrent(state, ok);
      scores.push(state.score);
    }
    expect(scores).toEqual([100, 200, 350, 500, 500]);
    expect(state.streak).toBe(0);
    expect(state.longestStreak).toBe(4);
  });

  it('asks every question once and finishes when all answers are right', () => {
    const states = playSession(pack, { seed: 7 }, [true]);
    const last = states[states.length - 1];
    expect(last?.status).toBe('finished');
    expect(last?.current).toBeNull();
    expect(last?.log.map((e) => e.questionId).sort()).toEqual(pack.questions.map((q) => q.id).sort());
  });

  it('brings a missed question back once, after the gap', () => {
    let state = createSession(pack, { seed: 3, comebackGap: 2 });
    const missedId = state.current?.question.id;
    state = answerCurrent(state, false);
    state = answerCurrent(state, true);
    state = answerCurrent(state, true);
    expect(state.current?.question.id).toBe(missedId);
    expect(state.current?.comeback).toBe(true);
    state = answerCurrent(state, false);
    while (state.status === 'active') {
      expect(state.current?.question.id === missedId && state.current?.comeback).toBe(false);
      state = answerCurrent(state, true);
    }
    expect(state.log.filter((e) => e.questionId === missedId)).toHaveLength(2);
  });

  it('asks comebacks at the end when no new questions are left', () => {
    const small = makePack([1, 2]);
    const states = playSession(small, { seed: 5 }, [false, true, true]);
    const log = states[states.length - 1]?.log ?? [];
    expect(log.map((e) => e.comeback)).toEqual([false, false, true]);
  });

  it('is repeatable for the same seed and answers', () => {
    const answers = [true, false, true, true, false, true];
    const a = playSession(pack, { seed: 99 }, answers);
    const b = playSession(pack, { seed: 99 }, answers);
    expect(b).toEqual(a);
  });

  it('stops after maxQuestions answers', () => {
    const states = playSession(pack, { seed: 1, maxQuestions: 3 }, [true]);
    const last = states[states.length - 1];
    expect(last?.answered).toBe(3);
    expect(last?.status).toBe('finished');
  });

  it('does not change the old state and ignores events once finished', () => {
    const first = createSession(pack, { seed: 1 });
    const second = answerCurrent(first, true);
    expect(first.answered).toBe(0);
    expect(first.log).toHaveLength(0);
    expect(second.answered).toBe(1);
    const finished = playSession(pack, { seed: 1 }, [true]).at(-1);
    if (finished === undefined) throw new Error('no states');
    expect(next(finished, { type: 'answer', response: 0 })).toBe(finished);
  });

  it('records each answer in the log', () => {
    let state = createSession(pack, { seed: 2 });
    const question = state.current?.question;
    if (question === undefined) throw new Error('no question');
    state = answerCurrent(state, false);
    expect(state.log).toHaveLength(1);
    expect(state.log[0]).toMatchObject({
      step: 0,
      questionId: question.id,
      skillTag: question.skillTag,
      correct: false,
      points: 0,
      comeback: false,
      feedback: 'Not this.',
    });
  });

  it('rejects bad options', () => {
    expect(() => createSession(pack, { seed: 1, maxQuestions: 0 })).toThrow(RangeError);
    expect(() => createSession(pack, { seed: 1, comebackGap: -1 })).toThrow(RangeError);
  });

  it('plays the fractions fixture, including every question type', () => {
    const fractions = fractionsJson as unknown as QuestionPack;
    const states = playSession(fractions, { seed: 11 }, [true, true, false, true]);
    const last = states.at(-1);
    expect(last?.status).toBe('finished');
    const state = createSession(fractions, { seed: 11 });
    if (state.current === null) throw new Error('no question');
    expect(answerFor(state.current.question, true)).toBeDefined();
  });
});
