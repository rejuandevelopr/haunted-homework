// Pure: the Pumpkin Warden's seed volleys (design 3.7, requirements 16.6 and 16.8). A wrong answer in the Bell
// Tower starts one volley: the warden winds up for `WIND_UP_SECONDS` (he leans back), then throws `SEED_COUNT`
// seeds at once, fanned `SEED_SPREAD` radians apart and flying at `SEED_SPEED` meters per second. The volley is
// one mutable struct made once; `step` writes into it and returns how many seeds to release, so nothing is
// allocated per frame. No DOM, no three.js. The boss phases (`phaseOf`, design 3.7) have no counter of their own:
// they are read from the zone progress, so a phase is a quota answer like any other (requirements 16.2, 16.5, 16.7).
import type { RunProgress } from './progress';
import { ZONES } from './zones';

/** Boss phases of the fight: one per correct answer of the Bell Tower quota (requirement 16.2). */
export const BOSS_PHASES = 3;

/** The phase the fight is in: 1 to 3, or `defeated` once the third is broken. */
export type BossPhase = 1 | 2 | 3 | 'defeated';

/** True while the run is in the Bell Tower, the zone of the Pumpkin Warden. */
export function inBellTower(p: RunProgress): boolean {
  return ZONES[p.zoneIndex].id === 'bellTower';
}

/**
 * The boss phase of a run. In the Bell Tower it is `correctInZone + 1` (a wrong answer changes nothing, so the
 * phase stays, requirement 16.7) and `defeated` once all three are broken. Before the Bell Tower the fight has not
 * started, so the first phase waits.
 */
export function phaseOf(p: RunProgress): BossPhase {
  if (!inBellTower(p)) return 1;
  const broken = p.correctInZone;
  return broken >= BOSS_PHASES ? 'defeated' : ((broken + 1) as 1 | 2 | 3);
}

/** Shell cracks the pumpkin shows, 0 to 3: one per phase broken (requirement 16.5). 0 outside the Bell Tower. */
export function crackStageOf(p: RunProgress): number {
  if (!inBellTower(p)) return 0;
  return p.correctInZone >= BOSS_PHASES ? BOSS_PHASES : p.correctInZone;
}

/**
 * Segments left on the boss bar (requirements 16.4, 16.5): 3 at the start of the fight, one fewer for each phase
 * broken. Null outside the Bell Tower, where the bar is hidden.
 */
export function bossSegmentsLeft(p: RunProgress): number | null {
  if (!inBellTower(p)) return null;
  return BOSS_PHASES - crackStageOf(p);
}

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
