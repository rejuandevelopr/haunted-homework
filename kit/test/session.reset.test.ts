import { describe, expect, it } from 'vitest';
import { createSession, next } from '../src/engine/session';
import { answerCurrent, makePack } from './helpers/sessionHelpers';

describe('resetStreak', () => {
  const pack = makePack([1, 1, 2, 2, 3, 3]);

  it('sets the streak to 0 on an active session and changes nothing else', () => {
    let state = createSession(pack, { seed: 4 });
    state = answerCurrent(state, true);
    state = answerCurrent(state, true);
    state = answerCurrent(state, true);
    expect(state.streak).toBe(3);

    const reset = next(state, { type: 'resetStreak' });
    expect(reset.streak).toBe(0);
    expect(reset).toEqual({ ...state, streak: 0 });
    expect(reset.score).toBe(state.score);
    expect(reset.longestStreak).toBe(3);
    expect(reset.log).toHaveLength(state.log.length);
    expect(state.streak).toBe(3);
  });

  it('keeps the difficulty runs, so the next answers still adapt as before', () => {
    let state = createSession(pack, { seed: 4, startDifficulty: 3 });
    state = answerCurrent(state, true);
    state = answerCurrent(state, true);
    const reset = next(state, { type: 'resetStreak' });
    expect(reset.difficulty).toEqual(state.difficulty);
    const third = answerCurrent(reset, true);
    expect(third.difficulty.level).toBe(4);
    expect(third.streak).toBe(1);
  });

  it('returns the same state on a finished session', () => {
    let state = createSession(pack, { seed: 4 });
    while (state.status === 'active') state = answerCurrent(state, true);
    expect(state.current).toBeNull();
    const reset = next(state, { type: 'resetStreak' });
    expect(reset).toBe(state);
  });
});
