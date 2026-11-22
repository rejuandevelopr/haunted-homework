// Pure: the enemy director (design 3.5). Decides when a skeleton spawns. Per frame, in place: one mutable
// struct made once. No DOM, no three.js, no allocation per call. Spawn points and the "not in view" check
// belong to the zone world; the director only counts.
import type { ZoneRule } from './zones';

/** Seconds between two spawns (requirement 10.1). */
export const SPAWN_INTERVAL_SECONDS = 8;
/** Most enemies of all kinds at once (requirement 23.5). */
export const MAX_ENEMIES_TOTAL = 4;

export interface EnemyDirector {
  /** Most skeletons alive: the zone's `skeletonCap`, 0 in Relaxed_Mode. */
  cap: number;
  /** Seconds until the next spawn. */
  spawnTimer: number;
  /**
   * Skeletons in the zone: walking, dazed, bone piles and reassembling ones all count (requirement 10.1).
   * Only a zone change lowers it.
   */
  alive: number;
}

/** A director with no skeletons allowed; call `startZone` when a zone begins. */
export function createDirector(): EnemyDirector {
  return { cap: 0, spawnTimer: SPAWN_INTERVAL_SECONDS, alive: 0 };
}

/**
 * Zone start: nothing alive, the first skeleton comes after one interval. Zone 1 (cap 0) and Relaxed_Mode
 * never spawn (requirements 10.14, 13.4, 27.2).
 */
export function startZone(d: EnemyDirector, zone: Pick<ZoneRule, 'skeletonCap'>, relaxed: boolean): void {
  d.cap = relaxed ? 0 : Math.max(0, Math.min(zone.skeletonCap, MAX_ENEMIES_TOTAL));
  d.spawnTimer = SPAWN_INTERVAL_SECONDS;
  d.alive = 0;
}

/**
 * Advances the spawn timer by `dt` simulation seconds. Returns true when one skeleton should spawn now
 * (and counts it as alive). At the cap the timer waits at a full interval, so a spawn is always a whole
 * interval after the previous one.
 */
export function step(d: EnemyDirector, dt: number): boolean {
  if (d.alive >= d.cap) {
    d.spawnTimer = SPAWN_INTERVAL_SECONDS;
    return false;
  }
  if (!(dt > 0)) return false;
  d.spawnTimer -= dt;
  if (d.spawnTimer > 0) return false;
  d.spawnTimer = SPAWN_INTERVAL_SECONDS;
  d.alive += 1;
  return true;
}
