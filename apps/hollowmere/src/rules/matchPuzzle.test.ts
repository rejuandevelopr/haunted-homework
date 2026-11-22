import { checkAnswer } from '@hlk/kit';
import type { MatchQuestion } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import {
  createMatchPuzzle,
  isLeftBound,
  isLeftSelected,
  isRightBound,
  leftBoundTo,
  matchResponse,
  resetMatchPuzzle,
  shootLeft,
  shootRight,
} from './matchPuzzle';
import type { MatchPair } from './matchPuzzle';

const pairs: readonly MatchPair[] = [
  { left: '1/2', right: '0.5' },
  { left: '1/4', right: '0.25' },
  { left: '3/4', right: '0.75' },
];

describe('matchPuzzle', () => {
  it('creates an empty puzzle of the requested size', () => {
    expect(createMatchPuzzle(3)).toEqual({ selectedLeft: null, boundRight: [null, null, null] });
    expect(createMatchPuzzle(-1).boundRight).toEqual([]);
    expect(createMatchPuzzle(2.5).boundRight).toEqual([]);
  });

  it('selects a left spirit, then binds it to a right spirit', () => {
    const selected = shootLeft(createMatchPuzzle(3), 1);
    expect(selected.selectedLeft).toBe(1);
    const bound = shootRight(selected, 2);
    expect(bound).toEqual({ selectedLeft: null, boundRight: [null, 2, null] });
    expect(isLeftBound(bound, 1)).toBe(true);
    expect(isRightBound(bound, 2)).toBe(true);
    expect(leftBoundTo(bound, 2)).toBe(1);
    expect(leftBoundTo(bound, 0)).toBeNull();
  });

  it('re-selecting changes the selection, and the same left again changes nothing', () => {
    const a = shootLeft(createMatchPuzzle(3), 0);
    expect(shootLeft(a, 0)).toBe(a);
    const b = shootLeft(a, 2);
    expect(b.selectedLeft).toBe(2);
    expect(isLeftSelected(b, 2)).toBe(true);
    expect(isLeftSelected(b, 0)).toBe(false);
  });

  it('ignores a right spirit shot with no left selected and nothing bound', () => {
    const p = createMatchPuzzle(3);
    expect(shootRight(p, 1)).toBe(p);
  });

  it('releases a chain when a bound left spirit is shot', () => {
    const bound = shootRight(shootLeft(createMatchPuzzle(3), 0), 1);
    const released = shootLeft(bound, 0);
    expect(released.boundRight).toEqual([null, null, null]);
    expect(released.selectedLeft).toBeNull();
  });

  it('releases a chain when a bound right spirit is shot with no left selected', () => {
    const bound = shootRight(shootLeft(createMatchPuzzle(3), 0), 1);
    const released = shootRight(bound, 1);
    expect(released.boundRight).toEqual([null, null, null]);
  });

  it('keeps the selection when a chain is released', () => {
    const bound = shootRight(shootLeft(createMatchPuzzle(3), 0), 1);
    const p = shootLeft(shootLeft(bound, 2), 0);
    expect(p.selectedLeft).toBe(2);
    expect(p.boundRight).toEqual([null, null, null]);
  });

  it('moves a right spirit that is bound elsewhere, keeping the binding one to one', () => {
    const first = shootRight(shootLeft(createMatchPuzzle(3), 0), 2);
    const moved = shootRight(shootLeft(first, 1), 2);
    expect(moved.boundRight).toEqual([null, 2, null]);
    expect(moved.selectedLeft).toBeNull();
  });

  it('ignores out of range and non integer indices', () => {
    const p = shootLeft(createMatchPuzzle(3), 0);
    for (const bad of [-1, 3, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(shootLeft(p, bad)).toBe(p);
      expect(shootRight(p, bad)).toBe(p);
    }
  });

  it('does not change the puzzle it was given', () => {
    const p = shootLeft(createMatchPuzzle(3), 0);
    const snapshot = JSON.stringify(p);
    shootRight(p, 1);
    shootLeft(p, 1);
    expect(JSON.stringify(p)).toBe(snapshot);
  });

  it('answers null until every left spirit is bound', () => {
    let p = createMatchPuzzle(3);
    expect(matchResponse(p, pairs)).toBeNull();
    p = shootRight(shootLeft(p, 0), 0);
    p = shootRight(shootLeft(p, 1), 1);
    expect(matchResponse(p, pairs)).toBeNull();
    p = shootRight(shootLeft(p, 2), 2);
    expect(matchResponse(p, pairs)).toEqual({ '1/2': '0.5', '1/4': '0.25', '3/4': '0.75' });
  });

  it('answers null again after a chain is released', () => {
    let p = createMatchPuzzle(2);
    p = shootRight(shootLeft(p, 0), 0);
    p = shootRight(shootLeft(p, 1), 1);
    expect(matchResponse(p, pairs.slice(0, 2))).not.toBeNull();
    expect(matchResponse(shootLeft(p, 1), pairs.slice(0, 2))).toBeNull();
  });

  it('maps each left value to the right value of the bound spirit, so a swap reads as a wrong answer to the kit', () => {
    const question: MatchQuestion = {
      id: 'q',
      type: 'match',
      prompt: 'Match',
      difficulty: 2,
      explanation: 'Because.',
      pairs: [...pairs],
    } as unknown as MatchQuestion;
    let p = createMatchPuzzle(3);
    p = shootRight(shootLeft(p, 0), 1);
    p = shootRight(shootLeft(p, 1), 0);
    p = shootRight(shootLeft(p, 2), 2);
    const wrong = matchResponse(p, pairs);
    expect(wrong).toEqual({ '1/2': '0.25', '1/4': '0.5', '3/4': '0.75' });
    expect(checkAnswer(question, wrong!).correct).toBe(false);

    let fixed = createMatchPuzzle(3);
    fixed = shootRight(shootLeft(fixed, 0), 0);
    fixed = shootRight(shootLeft(fixed, 1), 1);
    fixed = shootRight(shootLeft(fixed, 2), 2);
    expect(checkAnswer(question, matchResponse(fixed, pairs)!).correct).toBe(true);
  });

  it('never answers an empty puzzle or one that does not fit the pairs', () => {
    expect(matchResponse(createMatchPuzzle(0), [])).toBeNull();
    let p = createMatchPuzzle(2);
    p = shootRight(shootLeft(p, 0), 0);
    p = shootRight(shootLeft(p, 1), 1);
    expect(matchResponse(p, pairs)).toBeNull();
  });

  it('resets every chain and the selection, and returns the same object when already clear', () => {
    const clear = createMatchPuzzle(3);
    expect(resetMatchPuzzle(clear)).toBe(clear);
    const busy = shootLeft(shootRight(shootLeft(clear, 0), 1), 2);
    expect(resetMatchPuzzle(busy)).toEqual(clear);
    expect(resetMatchPuzzle(shootLeft(clear, 1))).toEqual(clear);
  });
});
