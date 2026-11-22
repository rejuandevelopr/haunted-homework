import { checkAnswer } from '@hlk/kit';
import type { MatchQuestion } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createMatchPuzzle,
  isLeftBound,
  isLeftSelected,
  isRightBound,
  leftBoundTo,
  matchResponse,
  shootLeft,
  shootRight,
} from './matchPuzzle';
import type { MatchPair, MatchPuzzle } from './matchPuzzle';

type Shot = { readonly side: 'left' | 'right'; readonly index: number };

interface Model {
  selected: number | null;
  bound: (number | null)[];
}

// Pairs with distinct left and distinct right values, so a response names exactly one binding.
function makePairs(size: number): MatchPair[] {
  return Array.from({ length: size }, (_, i) => ({ left: `L${i}`, right: `R${i}` }));
}

function makeQuestion(pairs: readonly MatchPair[]): MatchQuestion {
  return {
    id: 'q',
    type: 'match',
    prompt: 'Match',
    difficulty: 2,
    explanation: 'Because.',
    pairs: [...pairs],
  } as unknown as MatchQuestion;
}

// The reference model, written from the requirements and not from the module.
function modelShoot(m: Model, shot: Shot, size: number): Model {
  const next: Model = { selected: m.selected, bound: m.bound.slice() };
  const { side, index } = shot;
  if (!Number.isInteger(index) || index < 0 || index >= size) return next;
  if (side === 'left') {
    if (next.bound[index] !== null) next.bound[index] = null;
    else next.selected = index;
    return next;
  }
  const owner = next.bound.indexOf(index);
  if (next.selected === null) {
    if (owner >= 0) next.bound[owner] = null;
    return next;
  }
  if (owner >= 0) next.bound[owner] = null;
  next.bound[next.selected] = index;
  next.selected = null;
  return next;
}

/** Whether a shot is a release of an existing chain, by the requirement 9.7 wording and not by the module. */
function isRelease(m: Model, shot: Shot, size: number): boolean {
  const { side, index } = shot;
  if (!Number.isInteger(index) || index < 0 || index >= size) return false;
  if (side === 'left') return m.bound[index] !== null;
  return m.selected === null && m.bound.includes(index);
}

// A pair count from 2 to 6, and shots on either side. Indices reach one step past each end, so out of range
// shots are mixed in. A `bind` step is a left shot then a right shot, which makes full bindings reachable.
const arbRun = fc.integer({ min: 2, max: 6 }).chain((size) => {
  const index = fc.integer({ min: -1, max: size });
  const single = fc.record({ side: fc.constantFrom('left' as const, 'right' as const), index });
  const bind = fc
    .tuple(fc.integer({ min: 0, max: size - 1 }), fc.integer({ min: 0, max: size - 1 }))
    .map(([l, r]): Shot[] => [
      { side: 'left', index: l },
      { side: 'right', index: r },
    ]);
  const step = fc.oneof({ weight: 3, arbitrary: single.map((s): Shot[] => [s]) }, { weight: 2, arbitrary: bind });
  return fc.record({
    size: fc.constant(size),
    steps: fc.array(step, { maxLength: 40 }).map((groups) => groups.flat()),
  });
});

function expectInvariants(p: MatchPuzzle, m: Model, size: number): void {
  expect(p.boundRight).toHaveLength(size);
  expect(p.boundRight).toEqual(m.bound);
  expect(p.selectedLeft).toBe(m.selected);

  // One to one: every chained right spirit is in range and is chained to exactly one left spirit.
  const rights = p.boundRight.filter((r): r is number => r !== null);
  for (const r of rights) expect(Number.isInteger(r) && r >= 0 && r < size).toBe(true);
  expect(new Set(rights).size).toBe(rights.length);

  // The selection is never a bound left spirit.
  if (p.selectedLeft !== null) {
    expect(p.selectedLeft >= 0 && p.selectedLeft < size).toBe(true);
    expect(p.boundRight[p.selectedLeft]).toBeNull();
  }

  // The query helpers agree with the state.
  for (let i = 0; i < size; i += 1) {
    expect(isLeftBound(p, i)).toBe(p.boundRight[i] !== null);
    expect(isRightBound(p, i)).toBe(p.boundRight.includes(i));
    expect(leftBoundTo(p, i)).toBe(p.boundRight.includes(i) ? p.boundRight.indexOf(i) : null);
    expect(isLeftSelected(p, i)).toBe(p.selectedLeft === i);
  }
}

describe('match puzzle properties', () => {
  // Feature: hollowmere-gameplay, Property 25: Spirit chains form a one to one binding
  // **Validates: Requirements 9.5, 9.6, 9.7**
  it('chains stay one to one, a shot on a bound spirit releases it, and the response only exists for a full binding', () => {
    let fullResponses = 0;
    let releases = 0;

    fc.assert(
      fc.property(arbRun, ({ size, steps }) => {
        const pairs = makePairs(size);
        const question = makeQuestion(pairs);
        let puzzle = createMatchPuzzle(size);
        let model: Model = { selected: null, bound: new Array<number | null>(size).fill(null) };
        expect(matchResponse(puzzle, pairs)).toBeNull();

        for (const shot of steps) {
          const before = puzzle;
          const modelBefore = model;
          const release = isRelease(modelBefore, shot, size);
          const wasSelected = modelBefore.selected;

          puzzle = shot.side === 'left' ? shootLeft(puzzle, shot.index) : shootRight(puzzle, shot.index);
          model = modelShoot(modelBefore, shot, size);

          expectInvariants(puzzle, model, size);

          // Shooting a bound spirit releases its chain and frees both ends.
          if (release) {
            releases += 1;
            if (shot.side === 'left') {
              expect(isLeftBound(puzzle, shot.index)).toBe(false);
              // A left release keeps the current selection (it does not select the freed spirit).
              expect(puzzle.selectedLeft).toBe(wasSelected);
            } else {
              expect(isRightBound(puzzle, shot.index)).toBe(false);
              expect(puzzle.selectedLeft).toBeNull();
            }
            expect(puzzle.boundRight.filter((r) => r !== null)).toHaveLength(
              modelBefore.bound.filter((r) => r !== null).length - 1,
            );
            // A release is an edit, never an answer: one chain is gone so the response is null.
            expect(matchResponse(puzzle, pairs)).toBeNull();
          }

          // A shot that changes nothing hands back the same object.
          if (
            model.selected === modelBefore.selected &&
            model.bound.every((r, i) => r === modelBefore.bound[i])
          ) {
            expect(puzzle).toBe(before);
          }

          // Binding with a selected left spirit chains exactly that pair, and the right spirit moves if it was taken.
          if (shot.side === 'right' && modelBefore.selected !== null && Number.isInteger(shot.index) && shot.index >= 0 && shot.index < size) {
            expect(puzzle.boundRight[modelBefore.selected]).toBe(shot.index);
            expect(leftBoundTo(puzzle, shot.index)).toBe(modelBefore.selected);
            expect(puzzle.selectedLeft).toBeNull();
          }

          // The response is null until every left spirit is bound, then it maps left values through the chains.
          const response = matchResponse(puzzle, pairs);
          const allBound = model.bound.every((r) => r !== null);
          if (!allBound) {
            expect(response).toBeNull();
          } else {
            fullResponses += 1;
            expect(response).not.toBeNull();
            expect(Object.keys(response!)).toHaveLength(size);
            for (let l = 0; l < size; l += 1) {
              expect(response![pairs[l]!.left]).toBe(pairs[model.bound[l]!]!.right);
            }
            // With distinct right values, the kit marks it correct only for the identity binding.
            const identity = model.bound.every((r, l) => r === l);
            expect(checkAnswer(question, response!).correct).toBe(identity);
          }
        }
      }),
      { numRuns: 300 },
    );

    // The generator reached both the release path and the full binding path.
    expect(releases).toBeGreaterThan(0);
    expect(fullResponses).toBeGreaterThan(0);
  });

  // Feature: hollowmere-gameplay, Property 25: Spirit chains form a one to one binding
  // **Validates: Requirements 9.5, 9.6, 9.7**
  it('binding every left spirit to a permutation answers with that permutation, and any release withdraws it', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 6 }).chain((size) =>
          fc.record({
            size: fc.constant(size),
            order: fc.shuffledSubarray(Array.from({ length: size }, (_, i) => i), { minLength: size, maxLength: size }),
            lefts: fc.shuffledSubarray(Array.from({ length: size }, (_, i) => i), { minLength: size, maxLength: size }),
          }),
        ),
        ({ size, order, lefts }) => {
          const pairs = makePairs(size);
          const question = makeQuestion(pairs);

          // lefts[k] is bound to order[k], in a shuffled sequence.
          let p = createMatchPuzzle(size);
          for (let k = 0; k < size; k += 1) {
            expect(matchResponse(p, pairs)).toBeNull();
            p = shootRight(shootLeft(p, lefts[k]!), order[k]!);
          }
          const response = matchResponse(p, pairs);
          expect(response).not.toBeNull();
          const expected: Record<string, string> = {};
          for (let k = 0; k < size; k += 1) expected[pairs[lefts[k]!]!.left] = pairs[order[k]!]!.right;
          expect(response).toEqual(expected);
          const identity = lefts.every((l, k) => order[k] === l);
          expect(checkAnswer(question, response!).correct).toBe(identity);

          // Shooting a bound left spirit releases it and withdraws the answer; binding it again restores it.
          const l0 = lefts[0]!;
          const r0 = order[0]!;
          const releasedLeft = shootLeft(p, l0);
          expect(releasedLeft.boundRight[l0]).toBeNull();
          expect(matchResponse(releasedLeft, pairs)).toBeNull();
          expect(matchResponse(shootRight(shootLeft(releasedLeft, l0), r0), pairs)).toEqual(expected);

          // Shooting a bound right spirit with nothing selected does the same.
          const releasedRight = shootRight(p, r0);
          expect(leftBoundTo(releasedRight, r0)).toBeNull();
          expect(matchResponse(releasedRight, pairs)).toBeNull();
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('match puzzle property: unit examples', () => {
  it('moving a taken right spirit to another left spirit frees the first one', () => {
    let p = createMatchPuzzle(2);
    p = shootRight(shootLeft(p, 0), 1);
    p = shootRight(shootLeft(p, 1), 1);
    expect(p.boundRight).toEqual([null, 1]);
  });
});
