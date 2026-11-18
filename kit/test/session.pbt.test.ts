import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createDifficulty, updateDifficulty } from '../src/engine/difficulty';
import { createSession } from '../src/engine/session';
import type { SessionLogEntry } from '../src/engine/session';
import { answerCurrent, makePack, playSession } from './helpers/sessionHelpers';

const RUNS = { numRuns: 300 };

const difficultiesArb = fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 20 });
const answersArb = fc.array(fc.boolean(), { minLength: 1, maxLength: 60 });

describe('session properties', () => {
  /**
   * Property: difficulty always stays within 1..5 for any answer sequence and any start level.
   * **Validates: Requirements 4**
   */
  it('difficulty always stays within 1..5', () => {
    fc.assert(
      fc.property(fc.double({ min: -20, max: 20, noNaN: true }), fc.array(fc.boolean(), { maxLength: 100 }), (start, answers) => {
        let state = createDifficulty(start);
        expect(state.level).toBeGreaterThanOrEqual(1);
        expect(state.level).toBeLessThanOrEqual(5);
        for (const correct of answers) {
          const before = state.level;
          state = updateDifficulty(state, correct);
          expect(Number.isInteger(state.level)).toBe(true);
          expect(state.level).toBeGreaterThanOrEqual(1);
          expect(state.level).toBeLessThanOrEqual(5);
          expect(Math.abs(state.level - before)).toBeLessThanOrEqual(1);
        }
      }),
      RUNS,
    );
  });

  /**
   * Property: inside a session the difficulty stays within 1..5 whatever the answers.
   * **Validates: Requirements 4**
   */
  it('session difficulty stays within 1..5', () => {
    fc.assert(
      fc.property(difficultiesArb, fc.integer(), fc.integer({ min: 1, max: 5 }), answersArb, (difficulties, seed, start, answers) => {
        const states = playSession(makePack(difficulties), { seed, startDifficulty: start }, answers);
        for (const state of states) {
          expect(state.difficulty.level).toBeGreaterThanOrEqual(1);
          expect(state.difficulty.level).toBeLessThanOrEqual(5);
        }
      }),
      RUNS,
    );
  });

  /**
   * Property: a question is never asked again before the pool is exhausted, except one comeback
   * for each question that was answered wrong, which always comes after the miss.
   * **Validates: Requirements 4**
   */
  it('never repeats a question early, and each miss comes back exactly once', () => {
    fc.assert(
      fc.property(
        difficultiesArb,
        fc.integer(),
        answersArb,
        fc.integer({ min: 0, max: 4 }),
        (difficulties, seed, answers, comebackGap) => {
          const pack = makePack(difficulties);
          const states = playSession(pack, { seed, comebackGap }, answers);
          const log = states[states.length - 1]?.log ?? [];
          const fresh = log.filter((e) => !e.comeback);
          const comebacks = log.filter((e) => e.comeback);

          // Every question is asked once as a fresh question.
          expect(fresh.map((e) => e.questionId).sort()).toEqual(pack.questions.map((q) => q.id).sort());

          // Each comeback follows a wrong fresh answer, and each miss has exactly one comeback.
          const missed = fresh.filter((e) => !e.correct);
          expect(comebacks.map((e) => e.questionId).sort()).toEqual(missed.map((e) => e.questionId).sort());
          for (const comeback of comebacks) {
            const miss = fresh.find((e) => e.questionId === comeback.questionId);
            expect(miss).toBeDefined();
            const missStep = miss?.step ?? Infinity;
            expect(comeback.step).toBeGreaterThan(missStep);
            // It waits for the gap, unless every new question was already asked.
            const freshBefore = log.slice(0, comeback.step).filter((e) => !e.comeback).length;
            const waited = comeback.step - missStep - 1;
            expect(waited >= comebackGap || freshBefore === pack.questions.length).toBe(true);
          }
        },
      ),
      RUNS,
    );
  });

  /**
   * Property: with an answer cap the session never exceeds it and still never repeats a question early.
   * **Validates: Requirements 4**
   */
  it('respects maxQuestions without early repeats', () => {
    fc.assert(
      fc.property(difficultiesArb, fc.integer(), answersArb, fc.integer({ min: 1, max: 25 }), (difficulties, seed, answers, maxQuestions) => {
        const states = playSession(makePack(difficulties), { seed, maxQuestions }, answers);
        const log = states[states.length - 1]?.log ?? [];
        expect(log.length).toBeLessThanOrEqual(maxQuestions);
        const freshIds = log.filter((e) => !e.comeback).map((e) => e.questionId);
        expect(new Set(freshIds).size).toBe(freshIds.length);
      }),
      RUNS,
    );
  });

  /**
   * Property: the score is never negative, never decreases, and goes up by at least 100 on every correct answer.
   * **Validates: Requirements 4**
   */
  it('score is never negative and never decreases on a correct answer', () => {
    fc.assert(
      fc.property(difficultiesArb, fc.integer(), answersArb, (difficulties, seed, answers) => {
        let state = createSession(makePack(difficulties), { seed });
        let previous = 0;
        let i = 0;
        while (state.status === 'active') {
          const correct = answers[i % answers.length] ?? true;
          state = answerCurrent(state, correct);
          i++;
          expect(state.score).toBeGreaterThanOrEqual(0);
          expect(state.score).toBeGreaterThanOrEqual(previous);
          if (correct) expect(state.score - previous).toBeGreaterThanOrEqual(100);
          else expect(state.score).toBe(previous);
          previous = state.score;
        }
        const entries: readonly SessionLogEntry[] = state.log;
        for (const entry of entries) {
          expect(entry.points).toBe(!entry.correct ? 0 : entry.streakAfter >= 3 ? 150 : 100);
        }
      }),
      RUNS,
    );
  });

  /**
   * Property: the same seed and the same answers always give the same session.
   * **Validates: Requirements 4**
   */
  it('is repeatable for the same seed and answers', () => {
    fc.assert(
      fc.property(difficultiesArb, fc.integer(), answersArb, (difficulties, seed, answers) => {
        const pack = makePack(difficulties);
        expect(playSession(pack, { seed }, answers)).toEqual(playSession(pack, { seed }, answers));
      }),
      RUNS,
    );
  });
});
