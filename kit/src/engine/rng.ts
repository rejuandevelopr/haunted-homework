/**
 * Seeded random numbers as pure functions.
 *
 * The session is a pure state machine, so it never calls `Math.random`. The
 * generator state is a single 32 bit integer kept inside the session state.
 * Each draw returns the value and the next state (mulberry32), so a run can be
 * replayed exactly from its seed.
 */

/** One draw from the generator: a value and the state to use for the next draw. */
export interface RandomResult {
  /** A number in the range `[0, 1)`. */
  readonly value: number;
  /** The generator state after this draw. */
  readonly state: number;
}

/**
 * Turn any number into a valid generator state.
 *
 * @param seed Any number. Fractions are cut off, `NaN` and infinities become 0.
 * @returns An unsigned 32 bit integer.
 */
export function seedToState(seed: number): number {
  return Math.trunc(seed) >>> 0;
}

/**
 * Draw the next number from the generator.
 *
 * @param state The current generator state (see {@link seedToState}).
 * @returns The drawn value in `[0, 1)` and the next state.
 */
export function nextRandom(state: number): RandomResult {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), nextState | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: nextState };
}

/**
 * Draw a whole number from `0` up to but not including `bound`.
 *
 * @param state The current generator state.
 * @param bound The exclusive upper limit. Must be at least 1.
 * @returns The drawn integer (as `value`) and the next state.
 */
export function randomInt(state: number, bound: number): RandomResult {
  const draw = nextRandom(state);
  return { value: Math.floor(draw.value * Math.max(1, bound)), state: draw.state };
}
