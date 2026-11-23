// Pure: the Pumpkin Warden's seed volleys (design 3.7, requirements 16.6 and 16.8). A wrong answer in the Bell
// Tower starts one volley: the warden winds up for `WIND_UP_SECONDS` (he leans back), then throws `SEED_COUNT`
// seeds at once, fanned `SEED_SPREAD` radians apart and flying at `SEED_SPEED` meters per second. The volley is
// one mutable struct made once; `step` writes into it and returns how many seeds to release, so nothing is
// allocated per frame. No DOM, no three.js. Boss phases (`phaseOf`) join this module in task 26.

/** Seeds one volley throws (requirement 16.6: at least 3). */
export const SEED_COUNT = 3;
/** How fast a seed flies, in m/s (requirement 16.6: at most 3). */
export const SEED_SPEED = 3;
/** Sim seconds between the start of a volley and the throw (requirement 16.6). */
export const WIND_UP_SECONDS = 0.5;
/** Angle between two neighbouring seeds of a volley, in radians. */
export const SEED_SPREAD = 0.35;
/** Sim seconds a seed lives when nothing stops it (design 5.9). */
export const SEED_LIFETIME_SECONDS = 6;
/** Seed sphere radius in meters (design 5.9). */
export const SEED_RADIUS = 0.15;
/** Seeds the instanced mesh holds: four volleys. */
export const SEED_CAPACITY = 12;

export interface SeedVolley {
  /** Sim seconds of wind up left. 0 when no volley is winding up. */
  windUp: number;
  /** Seeds still to throw at the end of the wind up. 0 when no volley is winding up. */
  pending: number;
}

/** An idle volley. */
export function createVolley(): SeedVolley {
  return { windUp: 0, pending: 0 };
}

/** True while the warden winds up (leans back) before a throw. */
export function isWindingUp(v: SeedVolley): boolean {
  return v.pending > 0;
}

/**
 * Starts one volley (a wrong answer in the Bell Tower, requirement 16.6). A volley that is still winding up
 * is not stacked: the warden throws once, so a fast second wrong answer cannot double the seeds.
 */
export function startVolley(v: SeedVolley): void {
  if (v.pending > 0) return;
  v.windUp = WIND_UP_SECONDS;
  v.pending = SEED_COUNT;
}

/** Cancels a volley that has not been thrown (zone change, restart, boss defeated). */
export function cancelVolley(v: SeedVolley): void {
  v.windUp = 0;
  v.pending = 0;
}

/**
 * How far the warden has leaned back, 0 (upright) to 1 (full lean), from the wind up left. Rises over the wind up
 * and is 0 when no volley is winding up.
 */
export function windUpLean(v: SeedVolley): number {
  if (v.pending <= 0) return 0;
  const done = 1 - v.windUp / WIND_UP_SECONDS;
  return done < 0 ? 0 : done > 1 ? 1 : done;
}

/**
 * Advances the wind up by `dt` sim seconds. Returns the seeds to release this frame: `SEED_COUNT` on the frame
 * the wind up ends, 0 at every other time. A zero, negative or NaN `dt` changes nothing.
 */
export function step(v: SeedVolley, dt: number): number {
  if (v.pending <= 0 || !(dt > 0)) return 0;
  v.windUp -= dt;
  if (v.windUp > 0) return 0;
  const released = v.pending;
  v.windUp = 0;
  v.pending = 0;
  return released;
}

/**
 * The turn from the aim direction of seed `index` of `count`, in radians: the seeds fan out evenly round the
 * middle one, `SEED_SPREAD` apart (-SEED_SPREAD, 0, +SEED_SPREAD for three).
 */
export function seedTurn(index: number, count: number): number {
  return (index - (count - 1) / 2) * SEED_SPREAD;
}
