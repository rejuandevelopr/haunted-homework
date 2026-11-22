// Pure: the candle row of the order puzzle (design 3.11, requirements 9.3, 9.4, 9.8). Event time, immutable.
// No DOM, no three.js. One candle per item of the pack question; candles are numbered 1..n from left to right,
// and a candle's number is its item index plus one.
//
// A shot on a candle is a puzzle edit, not an answer. Only `orderResponse` produces something for the kit, and
// only when every candle is lit. So an undo never sends a kit answer and never costs wax.

export interface OrderPuzzle {
  /** Number of candles in the row (one per item). */
  readonly size: number;
  /** Item indices in the order the candles were lit. Never holds an index twice. */
  readonly lit: readonly number[];
}

/** A row of `size` unlit candles. A size that is not a whole number of at least 0 gives an empty row. */
export function createOrderPuzzle(size: number): OrderPuzzle {
  const n = Number.isInteger(size) && size > 0 ? size : 0;
  return { size: n, lit: [] };
}

/**
 * Applies one shot on the candle of pack item `item`.
 * - An unlit candle is lit and its index is appended to `lit`.
 * - The most recently lit candle is put out again (undo) and its index is removed.
 * - Any other lit candle is left alone.
 * - An item that is not a whole number from 0 to `size - 1` changes nothing.
 * Returns the same object when nothing changes.
 */
export function shootCandle(p: OrderPuzzle, item: number): OrderPuzzle {
  if (!Number.isInteger(item) || item < 0 || item >= p.size) return p;
  const last = p.lit.length - 1;
  if (last >= 0 && p.lit[last] === item) return { size: p.size, lit: p.lit.slice(0, last) };
  if (p.lit.includes(item)) return p;
  return { size: p.size, lit: [...p.lit, item] };
}

/**
 * The response for the kit: the item indices in lighting order once every candle is lit, otherwise `null`
 * (requirement 9.4). An empty row never answers.
 */
export function orderResponse(p: OrderPuzzle): readonly number[] | null {
  if (p.size <= 0 || p.lit.length !== p.size) return null;
  return p.lit;
}

/** Whether the candle of pack item `item` is lit. */
export function isCandleLit(p: OrderPuzzle, item: number): boolean {
  return p.lit.includes(item);
}

/** Puts every candle out, as after a wrong answer (requirement 9.8). Returns the same object when already clear. */
export function resetOrderPuzzle(p: OrderPuzzle): OrderPuzzle {
  return p.lit.length === 0 ? p : { size: p.size, lit: [] };
}
