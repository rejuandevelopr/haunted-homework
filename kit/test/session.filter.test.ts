import { describe, expect, it } from 'vitest';
import { createSession } from '../src/engine/session';
import { answerCurrent, makeMixedPack } from './helpers/sessionHelpers';
import type { QuestionSpec } from './helpers/sessionHelpers';

/** Two questions of each type, all at the start difficulty, so only the type decides. */
const SPECS: readonly QuestionSpec[] = [
  { type: 'multipleChoice', difficulty: 2 },
  { type: 'multipleChoice', difficulty: 2 },
  { type: 'numeric', difficulty: 2 },
  { type: 'numeric', difficulty: 2 },
  { type: 'order', difficulty: 2 },
  { type: 'order', difficulty: 2 },
  { type: 'match', difficulty: 2 },
  { type: 'match', difficulty: 2 },
];

describe('session type filter', () => {
  it('picks the first question from the wanted types', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const state = createSession(makeMixedPack(SPECS), { seed, types: ['order'] });
      expect(state.current?.question.type).toBe('order');
    }
  });

  it('accepts several wanted types', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const state = createSession(makeMixedPack(SPECS), { seed, types: ['order', 'match'] });
      expect(['order', 'match']).toContain(state.current?.question.type);
    }
  });

  it('treats an empty filter like no filter', () => {
    const pack = makeMixedPack(SPECS);
    expect(createSession(pack, { seed: 7, types: [] })).toEqual(createSession(pack, { seed: 7 }));
  });

  it('applies the filter given with an answer to the next pick', () => {
    const state = createSession(makeMixedPack(SPECS), { seed: 3, types: ['multipleChoice'] });
    const after = answerCurrent(state, true, ['match']);
    expect(after.current?.question.type).toBe('match');
  });

  it('falls back to any type when no wanted type is left', () => {
    const pack = makeMixedPack([
      { type: 'numeric', difficulty: 2 },
      ...SPECS.filter((s) => s.type !== 'numeric'),
    ]);
    let state = createSession(pack, { seed: 5, types: ['numeric'] });
    expect(state.current?.question.type).toBe('numeric');
    state = answerCurrent(state, true, ['numeric']);
    expect(state.status).toBe('active');
    expect(state.current?.comeback).toBe(false);
    expect(state.current?.question.type).not.toBe('numeric');
  });

  it('serves a due comeback before any new question, whatever the filter', () => {
    let state = createSession(makeMixedPack(SPECS), { seed: 9, types: ['order'], comebackGap: 0 });
    const missed = state.current?.questionIndex;
    state = answerCurrent(state, false, ['numeric']);
    expect(state.current?.comeback).toBe(true);
    expect(state.current?.questionIndex).toBe(missed);
  });
});
