// Pure: where the Answer Wisps of one question drift, so their signs never cover each other
// (design 5.2 Answer Wisps, requirements 6.1 and 6.3).
//
// Signs are 0.5 to 2.3 m wide, because sign text is never shrunk below the 24 px rule. Five equal
// lanes in a street sized wisp area are narrower than the widest signs, so equal lanes let
// neighbouring signs overlap. Instead, each wisp gets a slot sized to its own sign:
//
// - One row when every sign fits side by side with some drift room. Otherwise two rows: options
//   0, 2, 4 in the low row and 1, 3 in a row above it, so from the left the options still alternate
//   between the rows.
// - In a row, every slot is its sign's width plus an equal share of the spare width, with
//   `SLOT_GAP` between slots. A wisp drifts sideways only inside its own slot.
// - The upper row sits high enough that its lowest sign edge stays `ROW_GAP` above the highest head
//   of the low row, bob included.
//
// Seen from the front (along z), no two signs or bodies of one question can overlap while they drift.
// The depth drift is small (the zone's `halfDepth`), and `SLOT_GAP` leaves room for the perspective
// shift it causes. Each slot is passed to `setupWispPath` as an area of one lane, which keeps the
// speed cap and the stay inside rules of `wispPath.ts`.
//
// Runs when a question is presented, never per frame. No DOM, no three.js.
import { seedToState } from '@hlk/kit';
import { BOB_AMPLITUDE, type WispArea } from './wispPath';

/** Gap between neighbouring slots in a row, in meters. */
export const SLOT_GAP = 0.35;
/** Sideways drift room (each side) a wisp needs in a single row; less than this and two rows are used. */
export const MIN_DRIFT = 0.15;
/** Clear height between the low row's highest head and the upper row's lowest sign edge, in meters. */
export const ROW_GAP = 0.2;

/** The shape of one wisp, relative to its body center, in meters. */
export interface WispFigure {
  /** Top of the head above the body center. */
  readonly headTop: number;
  /** Top edge of the sign below the body center. */
  readonly signTopBelow: number;
  /** Half the body width, so a slot is never narrower than the body. */
  readonly bodyHalfWidth: number;
}

/** The drift area of one wisp: a `WispArea` of a single lane. Filled in place. */
export interface WispSlot extends WispArea {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  y: number;
}

export function createWispSlot(): WispSlot {
  return { x: 0, z: 0, halfWidth: 0, halfDepth: 0, y: 0 };
}

function positive(n: number): number {
  return n > 0 ? n : 0;
}

/** The width a wisp takes in a row: its sign, or its body when the sign is narrower. */
function figureWidth(figure: WispFigure, signWidth: number): number {
  const body = 2 * positive(figure.bodyHalfWidth);
  const sign = positive(signWidth);
  return sign > body ? sign : body;
}

/** The row of wisp `index` when `rows` rows are used: everything in row 0, or alternating. */
export function wispRow(index: number, rows: 1 | 2): 0 | 1 {
  return rows === 2 && index % 2 === 1 ? 1 : 0;
}

/**
 * Lays out the wisps of one question in `area` and writes one slot per wisp into `out`.
 *
 * @param signWidths World width of each wisp's sign, in option order.
 * @param signHeights World height of each wisp's sign, in option order.
 * @param count Wisps of the question (at most `out.length`).
 * @returns The rows used (1 or 2). 0 when there are no wisps.
 */
export function planWispSlots(
  area: WispArea,
  figure: WispFigure,
  signWidths: ArrayLike<number>,
  signHeights: ArrayLike<number>,
  count: number,
  out: WispSlot[],
): 0 | 1 | 2 {
  const n = Math.min(Math.max(0, Math.floor(count)), out.length);
  if (n === 0) return 0;
  const width = 2 * positive(area.halfWidth);

  let single = (n - 1) * SLOT_GAP;
  for (let i = 0; i < n; i++) single += figureWidth(figure, signWidths[i] ?? 0) + 2 * MIN_DRIFT;
  const rows: 1 | 2 = n === 1 || single <= width ? 1 : 2;

  // The upper row's height: its tallest sign hangs below its heads, clear of the low row's heads.
  let upperSign = 0;
  for (let i = 1; i < n; i += 2) upperSign = Math.max(upperSign, positive(signHeights[i] ?? 0));
  const rowStep =
    positive(figure.headTop) + positive(figure.signTopBelow) + upperSign + 2 * BOB_AMPLITUDE + ROW_GAP;

  for (let row = 0; row < rows; row++) {
    // Members of this row, in option order: index, index + step, ...
    const first = rows === 1 ? 0 : row;
    const step = rows;
    let members = 0;
    let used = 0;
    for (let i = first; i < n; i += step) {
      used += figureWidth(figure, signWidths[i] ?? 0);
      members += 1;
    }
    used += (members - 1) * SLOT_GAP;
    const spare = positive(width - used);
    const share = spare / members;
    // A row wider than the area (signs too wide for it) is centered and gets no sideways drift.
    let left = area.x - (used + spare) / 2;
    for (let i = first; i < n; i += step) {
      const lane = figureWidth(figure, signWidths[i] ?? 0) + share;
      const slot = out[i]!;
      slot.x = left + lane / 2;
      slot.y = row === 0 ? area.y : area.y + rowStep;
      slot.z = area.z;
      slot.halfWidth = share / 2;
      slot.halfDepth = positive(area.halfDepth);
      left += lane + SLOT_GAP;
    }
  }
  return rows;
}

/** A second seed from `seed` and a counter (a question number, a wisp index). Same inputs, same seed. */
export function mixSeed(seed: number, n: number): number {
  return (seedToState(seed) ^ Math.imul(Math.trunc(n) + 1, 0x85ebca6b)) >>> 0;
}
