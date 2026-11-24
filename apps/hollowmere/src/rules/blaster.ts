// Pure: the Lantern Blaster cooldown (design 3.9). Per frame, in place, real time.
// The cooldown runs in real time, so the slow motion during a card does not slow the shots after it.
// Shots are unlimited: there is no ammo.
//
// Digit key presses that arrive during the cooldown are queued (first in, first out) and fired one per
// cooldown, when it ends. The queue holds the digit, not a target: the caller picks the Nth target when the
// shot fires, so it matches what is on screen at that moment.

/** Seconds between two shots (requirement 5.4). */
export const SHOT_INTERVAL_SECONDS = 0.3;

/** Most digit presses waiting for the cooldown. A press beyond this is dropped (about a second of mashing). */
export const QUEUE_CAPACITY = 4;

export interface BlasterState {
  /** Real seconds until the next shot is allowed. */
  cooldown: number;
  /** Waiting digit presses, oldest first, in slots 0 to `queuedCount - 1`. */
  readonly queued: Uint8Array;
  queuedCount: number;
}

export function createBlaster(): BlasterState {
  return { cooldown: 0, queued: new Uint8Array(QUEUE_CAPACITY), queuedCount: 0 };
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

/**
 * Keeps digit key `n` (1 to 255) for when the cooldown ends.
 * @returns False when the queue is full (the press is dropped) or `n` is not a digit.
 */
export function queueDigit(b: BlasterState, n: number): boolean {
  if (!Number.isInteger(n) || n < 1 || n > 255 || b.queuedCount >= QUEUE_CAPACITY) return false;
  b.queued[b.queuedCount] = n;
  b.queuedCount += 1;
  return true;
}

/** Removes and returns the oldest waiting digit, or 0 when none waits. Allocation free. */
export function takeQueuedDigit(b: BlasterState): number {
  if (b.queuedCount === 0) return 0;
  const first = b.queued[0]!;
  for (let i = 1; i < b.queuedCount; i++) b.queued[i - 1] = b.queued[i]!;
  b.queuedCount -= 1;
  return first;
}

/** Drops every waiting digit, for example when play stops or the question changes. */
export function clearQueue(b: BlasterState): void {
  b.queuedCount = 0;
}
