// Pure: where the answer options sit on the spirit board, and how the arrow keys move between them.
// No DOM. The views place the option buttons and the planchette at these positions.
import { MAX_OPTIONS, MIN_OPTIONS } from '@hlk/kit';

/** A place on the board, in percent of the board's width and height (0 to 100). */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The keys that move the planchette. */
export type BoardKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

/** The middle of the board. The planchette rests here and goes here for numeric questions. */
export const CENTER: Point = { x: 50, y: 50 };

/** Half the width and height of the ring the options sit on, in percent of the board. */
const RADIUS_X = 30;
const RADIUS_Y = 24;
/** The first option sits at the top left. Angles run clockwise on screen. */
const START_ANGLE = (-135 * Math.PI) / 180;

/** True when `key` is one of the four arrow keys. */
export function isBoardKey(key: string): key is BoardKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';
}

/**
 * The option count the board can show: a whole number from `MIN_OPTIONS` to `MAX_OPTIONS`.
 * Anything else (too few, too many, a fraction, NaN) is brought into that range.
 */
export function clampOptionCount(count: number): number {
  if (!Number.isFinite(count)) return MIN_OPTIONS;
  return Math.min(MAX_OPTIONS, Math.max(MIN_OPTIONS, Math.trunc(count)));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Positions for the options, evenly spaced on an ellipse around the centre, the first at the top left.
 *
 * @param count Number of options. Brought into `MIN_OPTIONS..MAX_OPTIONS` by `clampOptionCount`.
 */
export function optionPositions(count: number): readonly Point[] {
  const n = clampOptionCount(count);
  const points: Point[] = [];
  for (let i = 0; i < n; i += 1) {
    const angle = START_ANGLE + (i * 2 * Math.PI) / n;
    points.push({ x: round2(CENTER.x + RADIUS_X * Math.cos(angle)), y: round2(CENTER.y + RADIUS_Y * Math.sin(angle)) });
  }
  return points;
}

/**
 * The option selected after an arrow key. Left and Up go to the previous option, Right and Down to the next,
 * and both wrap around. The result is always a valid index for `count` options.
 *
 * @param index The option selected now. Any whole number is brought into range first.
 * @param count Number of options. Brought into `MIN_OPTIONS..MAX_OPTIONS` by `clampOptionCount`.
 * @param key The arrow key pressed.
 */
export function moveSelection(index: number, count: number, key: BoardKey): number {
  const n = clampOptionCount(count);
  const start = Number.isFinite(index) ? Math.trunc(index) : 0;
  const step = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
  return (((start + step) % n) + n) % n;
}

/**
 * Where the planchette goes for the selected option: always one of `positions`. An index out of range is
 * brought into range. With no positions at all it rests at the centre.
 *
 * @param positions From `optionPositions`.
 * @param index The selected option.
 */
export function planchetteTarget(positions: readonly Point[], index: number): Point {
  if (positions.length === 0) return CENTER;
  const start = Number.isFinite(index) ? Math.trunc(index) : 0;
  const i = ((start % positions.length) + positions.length) % positions.length;
  return positions[i] ?? CENTER;
}
