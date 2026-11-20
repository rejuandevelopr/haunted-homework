import { describe, expect, it } from 'vitest';
import { createSession } from '../src/engine/session';
import { answerCurrent, makeMixedPack, playSession } from './helpers/sessionHelpers';

const THREE = makeMixedPack([
  { type: 'multipleChoice', difficulty: 1 },
  { type: 'numeric', difficulty: 2 },
  { type: 'order', difficulty: 3 },
]);

describe('session repeat rounds', () => {
  it('starts in round 1 and keeps repeatRounds off by default', () => {
    const state = createSession(THREE, { seed: 1 });
    expect(state.round).toBe(1);
    expect(state.repeatRounds).toBe(false);
    expect(createSession(THREE, { seed: 1, repeatRounds: true }).repeatRounds).toBe(true);
  });

  it('starts a new round with every question unasked again and keeps score, streak, difficulty and log', () => {
    let state = createSession(THREE, { seed: 4, repeatRounds: true });
    for (let i = 0; i < 2; i++) state = answerCurrent(state, true);
    expect(state.round).toBe(1);
    const lastAsked = state.current?.questionIndex;
    state = answerCurrent(state, true);

    expect(state.round).toBe(2);
    expect(state.status).toBe('active');
    expect(state.current).not.toBeNull();
    expect(state.current?.comeback).toBe(false);
    expect(state.current?.questionIndex).not.toBe(lastAsked);
    // Every question is unasked again, except the one just picked.
    expect(state.unasked).toHaveLength(THREE.questions.length - 1);
    // Score, streak, longest streak, difficulty and log carry over.
    const lastLog = state.log[state.log.length - 1];
    expect(state.log).toHaveLength(3);
    expect(state.score).toBe(lastLog?.scoreAfter);
    expect(state.score).toBeGreaterThan(0);
    expect(state.streak).toBe(3);
    expect(state.longestStreak).toBe(3);
    expect(state.difficulty.level).toBe(lastLog?.difficultyAfter);
    expect(state.answered).toBe(3);
  });

  it('serves a pending comeback before it starts a new round', () => {
    let state = createSession(THREE, { seed: 2, repeatRounds: true, comebackGap: 5 });
    state = answerCurrent(state, false);
    const missed = state.log[0]?.questionId;
    state = answerCurrent(state, true);
    state = answerCurrent(state, true);
    // Both new questions are done. The comeback is forced, still in round 1.
    expect(state.round).toBe(1);
    expect(state.current?.comeback).toBe(true);
    expect(state.current?.question.id).toBe(missed);
    state = answerCurrent(state, true);
    expect(state.round).toBe(2);
    expect(state.comebacks).toEqual([]);
    expect(state.current?.comeback).toBe(false);
  });

  it('keeps asking the only question of a one question pack', () => {
    let state = createSession(makeMixedPack([{ type: 'multipleChoice', difficulty: 1 }]), {
      seed: 1,
      repeatRounds: true,
    });
    for (let i = 0; i < 5; i++) {
      expect(state.status).toBe('active');
      expect(state.current?.questionIndex).toBe(0);
      expect(state.round).toBe(i + 1);
      state = answerCurrent(state, true);
    }
    expect(state.status).toBe('active');
  });

  it('still finishes when repeatRounds is off', () => {
    const states = playSession(THREE, { seed: 3 }, [true]);
    const last = states[states.length - 1];
    expect(last?.status).toBe('finished');
    expect(last?.current).toBeNull();
    expect(last?.round).toBe(1);
    expect(last?.log).toHaveLength(3);
  });

  it('still stops at maxQuestions when repeatRounds is on', () => {
    let state = createSession(THREE, { seed: 3, repeatRounds: true, maxQuestions: 4 });
    for (let i = 0; i < 4; i++) state = answerCurrent(state, true);
    expect(state.status).toBe('finished');
    expect(state.log).toHaveLength(4);
  });
});
