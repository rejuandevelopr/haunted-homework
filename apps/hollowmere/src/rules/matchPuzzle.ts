// Pure: the spirit chains of the match puzzle (design 3.11, requirements 9.5, 9.6, 9.7, 9.8). Event time,
// immutable. No DOM, no three.js. One left spirit and one right spirit per pair of the pack question.
//
// Both kinds of spirit are numbered by the pair they come from, in pack order: left spirit `i` carries
// `pairs[i].left` and right spirit `j` carries `pairs[j].right`. Where the right spirits stand (they are shuffled
// with the app generator) is a placement matter for the view; the puzzle always talks about pair indices.
//
// A shot on a spirit is a puzzle edit, not an answer. Only `matchResponse` produces something for the kit, and
// only when every left spirit is bound. So releasing a chain never sends a kit answer and never costs wax.
//
// Invariants: `boundRight[l]` is the right spirit chained to left spirit `l`, or `null`. No right spirit
// appears twice (one to one). `selectedLeft` is never a bound left spirit.

import type { MatchQuestion, MatchResponse } from '@hlk/kit';

/** One pair of a kit `match` question. */
export type MatchPair = MatchQuestion['pairs'][number];

export interface MatchPuzzle {
  /** The left spirit waiting for a right spirit, or `null`. Never a bound one. */
  readonly selectedLeft: number | null;
  /** For each left spirit, the right spirit chained to it, or `null`. Its length is the number of pairs. */
  readonly boundRight: readonly (number | null)[];
}

function isIndex(p: MatchPuzzle, i: number): boolean {
  return Number.isInteger(i) && i >= 0 && i < p.boundRight.length;
}

/** `size` pairs, nothing selected, nothing bound. A size that is not a whole number of at least 0 gives an empty puzzle. */
export function createMatchPuzzle(size: number): MatchPuzzle {
  const n = Number.isInteger(size) && size > 0 ? size : 0;
  return { selectedLeft: null, boundRight: new Array<number | null>(n).fill(null) };
}

/**
 * Applies one shot on left spirit `left`.
 * - A bound left spirit has its chain released (requirement 9.7). The current selection is kept.
 * - An unbound left spirit becomes the selected one, replacing any earlier selection.
 * - An index that is not a whole number from 0 to `size - 1` changes nothing, and neither does selecting the
 *   spirit that is already selected.
 * Returns the same object when nothing changes.
 */
export function shootLeft(p: MatchPuzzle, left: number): MatchPuzzle {
  if (!isIndex(p, left)) return p;
  if (p.boundRight[left] !== null) {
    const boundRight = p.boundRight.slice();
    boundRight[left] = null;
    return { selectedLeft: p.selectedLeft, boundRight };
  }
  if (p.selectedLeft === left) return p;
  return { selectedLeft: left, boundRight: p.boundRight };
}

/**
 * Applies one shot on right spirit `right`.
 * - With a left spirit selected, the two are chained (requirement 9.6) and the selection is cleared. A right
 *   spirit that was chained to another left spirit is moved, so the binding stays one to one.
 * - With no left spirit selected, a bound right spirit has its chain released (requirement 9.7). An unbound one
 *   changes nothing.
 * - An index that is not a whole number from 0 to `size - 1` changes nothing.
 * Returns the same object when nothing changes.
 */
export function shootRight(p: MatchPuzzle, right: number): MatchPuzzle {
  if (!isIndex(p, right)) return p;
  const owner = p.boundRight.indexOf(right);
  const boundRight = p.boundRight.slice();
  if (p.selectedLeft === null) {
    if (owner < 0) return p;
    boundRight[owner] = null;
    return { selectedLeft: null, boundRight };
  }
  if (owner >= 0) boundRight[owner] = null;
  boundRight[p.selectedLeft] = right;
  return { selectedLeft: null, boundRight };
}

/**
 * The response for the kit: each left value mapped to the right value of the spirit chained to it, once every
 * left spirit is bound (requirement 9.6), otherwise `null`. `pairs` are the pairs of the pack question in pack
 * order. An empty puzzle, or one whose size differs from `pairs`, never answers.
 */
export function matchResponse(p: MatchPuzzle, pairs: readonly MatchPair[]): MatchResponse | null {
  const n = p.boundRight.length;
  if (n === 0 || pairs.length !== n) return null;
  const entries: [string, string][] = [];
  const seen = new Set<number>();
  for (let l = 0; l < n; l += 1) {
    const r = p.boundRight[l];
    if (r === null || r === undefined || r < 0 || r >= n || seen.has(r)) return null;
    seen.add(r);
    entries.push([pairs[l]!.left, pairs[r]!.right]);
  }
  return Object.fromEntries(entries);
}

/** Whether left spirit `left` has a chain. */
export function isLeftBound(p: MatchPuzzle, left: number): boolean {
  return isIndex(p, left) && p.boundRight[left] !== null;
}

/** Whether right spirit `right` has a chain. */
export function isRightBound(p: MatchPuzzle, right: number): boolean {
  return p.boundRight.includes(right);
}

/** The left spirit chained to right spirit `right`, or `null`. */
export function leftBoundTo(p: MatchPuzzle, right: number): number | null {
  const owner = p.boundRight.indexOf(right);
  return owner < 0 ? null : owner;
}

/** Whether left spirit `left` is the selected one. */
export function isLeftSelected(p: MatchPuzzle, left: number): boolean {
  return p.selectedLeft === left;
}

/** Releases every chain and clears the selection, as after a wrong answer (requirement 9.8). Returns the same object when already clear. */
export function resetMatchPuzzle(p: MatchPuzzle): MatchPuzzle {
  if (p.selectedLeft === null && p.boundRight.every((r) => r === null)) return p;
  return createMatchPuzzle(p.boundRight.length);
}
