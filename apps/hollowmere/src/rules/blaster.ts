// Pure: the Lantern Blaster cooldown (design 3.9). Per frame, in place, real time.
// The cooldown runs in real time, so the slow motion during a card does not slow the shots after it.
// Shots are unlimited: there is no ammo.

/** Seconds between two shots (requirement 5.4). */
export const SHOT_INTERVAL_SECONDS = 0.3;

export interface BlasterState {
  /** Real seconds until the next shot is allowed. */
  cooldown: number;
}

export function createBlaster(): BlasterState {
  return { cooldown: 0 };
}

/** True and starts the cooldown when the blaster is ready. Otherwise false and no change. */
export function tryFire(b: BlasterState): boolean {
  if (b.cooldown > 0) return false;
  b.cooldown = SHOT_INTERVAL_SECONDS;
  return true;
}

/** Counts the cooldown down with the real frame delta. */
export function step(b: BlasterState, realDt: number): void {
  if (b.cooldown > 0 && realDt > 0) {
    const left = b.cooldown - realDt;
    b.cooldown = left > 0 ? left : 0;
  }
}
