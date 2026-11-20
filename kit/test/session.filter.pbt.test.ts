import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createSession } from '../src/engine/session';
import type { SessionOptions, SessionState } from '../src/engine/session';
import { QUESTION_TYPES } from '../src/schema/pack';
import type { QuestionPack, QuestionType } from '../src/schema/pack';
import { validatePack } from '../src/validate/validatePack';
import { answerCurrent, arbPack } from './helpers/sessionHelpers';

const RUNS = { numRuns: 200 };

interface Step {
  readonly correct: boolean;
  readonly types: readonly QuestionType[];
}

const arbTypes = fc.subarray([...QUESTION_TYPES]);
const arbSteps = fc.array(fc.record({ correct: fc.boolean(), types: arbTypes }), { minLength: 1, maxLength: 60 });
const arbSeed = fc.integer();
const arbGap = fc.integer({ min: 0, max: 4 });
const arbStart = fc.integer({ min: 1, max: 5 });

/**
 * Play until the session finishes or `limit` answers were given. Step `i % steps.length` decides
 * whether answer i is right and which types are wanted for the next pick. Returns every state, first included.
 */
function play(
  pack: QuestionPack,
  options: SessionOptions,
  steps: readonly Step[],
  limit: number,
  useStepTypes = true,
): SessionState[] {
  let state = createSession(pack, options);
  const states = [state];
  for (let i = 0; i < limit && state.status === 'active'; i++) {
    const step = steps[i % steps.length] as Step;
    state = answerCurrent(state, step.correct, useStepTypes ? step.types : undefined);
    states.push(state);
  }
  return states;
}

/** The types wanted for the pick that follows answer `i` (the first pick uses `options.types`). */
function wantedFor(options: SessionOptions, steps: readonly Step[], pickIndex: number): readonly QuestionType[] {
  if (pickIndex === 0) return options.types ?? [];
  return (steps[(pickIndex - 1) % steps.length] as Step).types;
}

describe('arbPack', () => {
  it('only generates packs that pass validatePack', () => {
    fc.assert(
      fc.property(arbPack, (pack) => {
        expect(validatePack(pack).ok).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});

describe('session type filter and rounds properties', () => {
  // Feature: hollowmere-gameplay, Property 1: Type filter prefers wanted types and falls back only when needed
  /**
   * A new question picked under a filter is of a wanted type whenever the eligible pool held one,
   * and of another type only when the pool held no wanted type.
   * **Validates: Requirements 2.1, 2.4, 2.5**
   */
  it('Property 1: type filter prefers wanted types and falls back only when needed', () => {
    fc.assert(
      fc.property(
        arbPack,
        arbSeed,
        arbStart,
        arbGap,
        fc.boolean(),
        arbTypes,
        arbSteps,
        (pack, seed, startDifficulty, comebackGap, repeatRounds, firstTypes, steps) => {
          const options: SessionOptions = { seed, startDifficulty, comebackGap, repeatRounds, types: firstTypes };
          const states = play(pack, options, steps, 40);
          const allIndexes = pack.questions.map((_, i) => i);
          for (let k = 0; k < states.length; k++) {
            const after = states[k] as SessionState;
            const current = after.current;
            if (current === null || current.comeback) continue;

            // Eligible pool of this pick, rebuilt from the state before the answer.
            const before = k === 0 ? null : (states[k - 1] as SessionState);
            let pool: readonly number[];
            if (before === null) pool = allIndexes;
            else if (before.unasked.length > 0) pool = before.unasked;
            else {
              const last = before.current?.questionIndex ?? -1;
              pool = allIndexes.length > 1 ? allIndexes.filter((i) => i !== last) : allIndexes;
            }
            expect(pool).toContain(current.questionIndex);

            const wanted = wantedFor(options, steps, k);
            if (wanted.length === 0) continue;
            const wantedInPool = pool.filter((i) => wanted.includes((pack.questions[i] as { type: QuestionType }).type));
            // Wanted type available means a wanted type is picked. A fallback happens only when none was left.
            if (wantedInPool.length > 0) expect(wanted).toContain(current.question.type);
            if (!wanted.includes(current.question.type)) expect(wantedInPool).toHaveLength(0);
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: hollowmere-gameplay, Property 2: A filter of all four types changes nothing
  /**
   * Model test: a session with all four types on every call equals a session with no types, state by state.
   * **Validates: Requirements 2.2, 2.3, 2.12**
   */
  it('Property 2: a filter of all four types changes nothing', () => {
    fc.assert(
      fc.property(
        arbPack,
        arbSeed,
        arbStart,
        arbGap,
        fc.boolean(),
        fc.option(fc.integer({ min: 1, max: 30 }), { nil: undefined }),
        arbSteps,
        (pack, seed, startDifficulty, comebackGap, repeatRounds, maxQuestions, steps) => {
          const base: SessionOptions = {
            seed,
            startDifficulty,
            comebackGap,
            repeatRounds,
            ...(maxQuestions === undefined ? {} : { maxQuestions }),
          };
          let filtered = createSession(pack, { ...base, types: QUESTION_TYPES });
          let plain = createSession(pack, base);
          expect(filtered).toEqual(plain);
          for (let i = 0; i < 60 && plain.status === 'active'; i++) {
            const correct = (steps[i % steps.length] as Step).correct;
            filtered = answerCurrent(filtered, correct, QUESTION_TYPES);
            plain = answerCurrent(plain, correct);
            expect(filtered).toEqual(plain);
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: hollowmere-gameplay, Property 3: Comebacks come back exactly once, before new questions
  /**
   * Under any filter, a due comeback is served before any new question, and every wrong answer to
   * a non comeback question comes back exactly once.
   * **Validates: Requirements 2.6, 2.18**
   */
  it('Property 3: comebacks come back exactly once, before new questions', () => {
    fc.assert(
      fc.property(
        arbPack,
        arbSeed,
        arbStart,
        arbGap,
        arbTypes,
        arbSteps,
        (pack, seed, startDifficulty, comebackGap, firstTypes, steps) => {
          const states = play(pack, { seed, startDifficulty, comebackGap, types: firstTypes }, steps, 1000);
          const last = states[states.length - 1] as SessionState;
          expect(last.status).toBe('finished');

          // A new question is never picked while a comeback is due.
          for (const state of states) {
            if (state.current === null || state.current.comeback) continue;
            expect(state.comebacks.every((c) => c.dueAt > state.answered)).toBe(true);
          }

          // Each wrong answer to a non comeback question has exactly one comeback, after it.
          const missed = last.log.filter((e) => !e.comeback && !e.correct);
          const comebacks = last.log.filter((e) => e.comeback);
          expect(comebacks.map((e) => e.questionId).sort()).toEqual(missed.map((e) => e.questionId).sort());
          for (const entry of comebacks) {
            const miss = missed.find((e) => e.questionId === entry.questionId);
            expect(entry.step).toBeGreaterThan(miss?.step ?? Infinity);
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: hollowmere-gameplay, Property 4: Adaptive difficulty is unchanged by filters
  /**
   * Two wrong in a row lower the target by 1 (min 1), three right in a row raise it by 1 (max 5),
   * and the target stays within 1 to 5, whatever filter is used.
   * **Validates: Requirements 2.7**
   */
  it('Property 4: adaptive difficulty is unchanged by filters', () => {
    fc.assert(
      fc.property(
        arbPack,
        arbSeed,
        arbStart,
        arbGap,
        fc.boolean(),
        arbTypes,
        arbSteps,
        (pack, seed, startDifficulty, comebackGap, repeatRounds, firstTypes, steps) => {
          const states = play(pack, { seed, startDifficulty, comebackGap, repeatRounds, types: firstTypes }, steps, 60);
          let level = startDifficulty;
          let right = 0;
          let wrong = 0;
          expect((states[0] as SessionState).difficulty.level).toBe(level);
          for (let i = 1; i < states.length; i++) {
            const state = states[i] as SessionState;
            const correct = (steps[(i - 1) % steps.length] as Step).correct;
            if (correct) {
              right += 1;
              wrong = 0;
              if (right === 3) {
                level = Math.min(5, level + 1);
                right = 0;
              }
            } else {
              wrong += 1;
              right = 0;
              if (wrong === 2) {
                level = Math.max(1, level - 1);
                wrong = 0;
              }
            }
            expect(state.difficulty.level).toBe(level);
            expect(state.difficulty.level).toBeGreaterThanOrEqual(1);
            expect(state.difficulty.level).toBeLessThanOrEqual(5);
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: hollowmere-gameplay, Property 5: Repeat rounds keep the session going without repeats
  /**
   * With repeat rounds on and no answer cap the session never ends. Within one round no question is
   * asked twice except as a comeback, and a new round does not open with the question just asked.
   * **Validates: Requirements 2.9, 2.10, 2.11, 2.18**
   */
  it('Property 5: repeat rounds keep the session going without repeats', () => {
    fc.assert(
      fc.property(
        arbPack,
        arbSeed,
        arbStart,
        arbGap,
        arbTypes,
        arbSteps,
        fc.integer({ min: 1, max: 120 }),
        (pack, seed, startDifficulty, comebackGap, firstTypes, steps, answers) => {
          const states = play(pack, { seed, startDifficulty, comebackGap, repeatRounds: true, types: firstTypes }, steps, answers);
          expect(states).toHaveLength(answers + 1);
          for (const state of states) {
            expect(state.status).toBe('active');
            expect(state.current).not.toBeNull();
          }

          // Within one round, each question is asked once as a new question.
          const seen = new Set<string>();
          for (let i = 0; i + 1 < states.length; i++) {
            const state = states[i] as SessionState;
            const current = state.current;
            if (current === null || current.comeback) continue;
            const key = `${state.round}:${current.questionIndex}`;
            expect(seen.has(key)).toBe(false);
            seen.add(key);
          }

          // A new round opens with a different question than the one just asked.
          for (let i = 0; i + 1 < states.length; i++) {
            const before = states[i] as SessionState;
            const after = states[i + 1] as SessionState;
            if (after.round > before.round) {
              expect(after.round).toBe(before.round + 1);
              expect(after.current?.questionIndex).not.toBe(before.current?.questionIndex);
            }
          }
        },
      ),
      RUNS,
    );
  });
});
