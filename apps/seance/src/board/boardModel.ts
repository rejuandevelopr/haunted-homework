// Pure: where the answer options sit on the spirit board, and how the arrow keys move between them.
// Pure: where the answers sit and how the arrow keys move between them. No DOM.
// In the Ghost Flashlight look this is the beam target model: the beam always lands on a real answer.
// `wallPositions` spreads the answers over the screen (seeded per question), `moveSelection` and `beamTarget`
// move and aim the beam. `optionPositions` (an even ring) is kept as the simple layout the tests also cover.
import { MAX_OPTIONS, MIN_OPTIONS, randomInt, seedToState } from '@hlk/kit';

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
const RADIUS_X = 28;
const RADIUS_Y = 20;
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

/** Where the beam goes for the selected answer: always one of `positions`. Same rule as `planchetteTarget`. */
export const beamTarget: (positions: readonly Point[], index: number) => Point = planchetteTarget;

/** The part of the screen the answers may use, in percent. The question sits above it. */
export const WALL_AREA = { x0: 8, x1: 92, y0: 36, y1: 86 } as const;
/** The wall is cut into 2 columns and 3 rows of cells. Every answer gets its own cell. */
export const WALL_COLS = 2;
export const WALL_ROWS = 3;
/** How far an answer may drift from the middle of its cell, in percent. Small enough that cells never collide. */
export const WALL_JITTER_X = 3;
export const WALL_JITTER_Y = 1.5;

/** A whole number made from some text (FNV-1a), for seeding a layout from a question id. */
export function seedFrom(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash % 2_000_000_000;
}

/**
 * Spreads `count` answers over the wall, in percent of the screen. The same seed always gives the same layout.
 * Each answer takes a different cell of a 2 by 3 grid (cells are picked with the seeded generator) and drifts a
 * little inside it. Two answers are always at least `cell width - 2 * WALL_JITTER_X` apart sideways, or
 * `cell height - 2 * WALL_JITTER_Y` apart up and down, so they never overlap, and every answer stays inside
 * `WALL_AREA`. The positions come back in reading order (top to bottom, left to right), so the arrow keys and
 * a screen reader meet the answers in the order they appear.
 *
 * @param count Number of answers. Brought into `MIN_OPTIONS..MAX_OPTIONS` by `clampOptionCount`.
 * @param seed Any whole number, for example `seedFrom(questionId)`.
 */
export function wallPositions(count: number, seed: number): readonly Point[] {
  const n = clampOptionCount(count);
  const cellW = (WALL_AREA.x1 - WALL_AREA.x0) / WALL_COLS;
  const cellH = (WALL_AREA.y1 - WALL_AREA.y0) / WALL_ROWS;
  let state = seedToState(seed);

  // Shuffle the cells with the seeded generator (Fisher-Yates), keep `n` of them, and put them in reading order.
  const cells = Array.from({ length: WALL_COLS * WALL_ROWS }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i -= 1) {
    const draw = randomInt(state, i + 1);
    state = draw.state;
    const other = cells[draw.value] ?? 0;
    cells[draw.value] = cells[i] ?? 0;
    cells[i] = other;
  }
  const chosen = cells.slice(0, n).sort((a, b) => a - b);

  return chosen.map((cell) => {
    const dx = randomInt(state, 21);
    const dy = randomInt(dx.state, 21);
    state = dy.state;
    const col = cell % WALL_COLS;
    const row = Math.floor(cell / WALL_COLS);
    return {
      x: round2(WALL_AREA.x0 + cellW * (col + 0.5) + ((dx.value - 10) / 10) * WALL_JITTER_X),
      y: round2(WALL_AREA.y0 + cellH * (row + 0.5) + ((dy.value - 10) / 10) * WALL_JITTER_Y),
    };
  });
}
