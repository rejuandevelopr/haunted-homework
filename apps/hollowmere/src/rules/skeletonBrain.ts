// Pure: the skeleton state machine (design 3.4). Per frame, in place: one mutable brain per pooled
// skeleton, `step` writes the wanted move into a reused `StepOut`. No DOM, no three.js, no allocation per call.
// The view applies the move through `CapsuleBody` (which stops it at colliders) and writes the corrected
// position back into `x` and `z`. The blaster never removes a skeleton: only `zoneCleared` leads to `inactive`.
import { WALK_SPEED } from '../entities/playerMath';

export type SkeletonMode =
  | 'inactive'
  | 'walking'
  | 'knockback'
  | 'dazed'
  | 'collapsing'
  | 'bonePile'
  | 'reassembling'
  | 'recovering';

export interface SkeletonBrain {
  mode: SkeletonMode;
  /** Feet position, written back by `CapsuleBody`. */
  x: number;
  z: number;
  /** Knockback velocity in m/s. */
  vx: number;
  vz: number;
  /** Seconds left in the current timed mode. */
  timer: number;
  /** Daze that continues after a knockback. */
  dazeLeft: number;
  /** Seconds before the skeleton can deal damage again (1.5 s after dealing damage). */
  contactCooldown: number;
}

/** The move `step` wants, in meters this call. Reused, never allocated per frame. */
export interface StepOut {
  moveX: number;
  moveZ: number;
}

/** Skeleton walking speed as a share of the player's `WALK_SPEED` (requirement 10.1). */
export const SKELETON_SPEED_FACTOR = 0.5;
export const SKELETON_SPEED = SKELETON_SPEED_FACTOR * WALK_SPEED;
export const KNOCKBACK_DISTANCE = 1.5;
export const KNOCKBACK_SECONDS = 0.2;
export const DAZE_SECONDS = 2;
export const COLLAPSE_RADIUS = 10;
export const BONE_PILE_SECONDS = 5;
export const REASSEMBLE_SECONDS = 1;
export const POST_REASSEMBLE_SAFE_SECONDS = 1;
export const CONTACT_COOLDOWN_SECONDS = 1.5;
export const COLLAPSE_SECONDS = 0.4;

/** Capsule radius and height of a skeleton in meters (the model stands about 1.7 m tall). */
export const SKELETON_RADIUS = 0.3;
export const SKELETON_HEIGHT = 1.7;
/** A skeleton touches the player when the gap between the two capsules is under this (design 5.8). */
export const CONTACT_MARGIN = 0.15;

const KNOCKBACK_SPEED = KNOCKBACK_DISTANCE / KNOCKBACK_SECONDS;
/** Distances shorter than this have no direction. */
const MIN_DISTANCE = 1e-6;
/** One `step` passes through at most this many modes (a long frame never loops for ever). */
const MAX_TRANSITIONS = 8;

/** A pooled skeleton that is not in the zone yet. */
export function createBrain(): SkeletonBrain {
  return { mode: 'inactive', x: 0, z: 0, vx: 0, vz: 0, timer: 0, dazeLeft: 0, contactCooldown: 0 };
}

/** Puts the skeleton into the zone at (x, z), walking, with no damage cooldown. */
export function spawn(b: SkeletonBrain, x: number, z: number): void {
  b.mode = 'walking';
  b.x = x;
  b.z = z;
  b.vx = 0;
  b.vz = 0;
  b.timer = 0;
  b.dazeLeft = 0;
  b.contactCooldown = 0;
}

/** The zone is cleared: the only way out of the game for a skeleton (requirement 10.7). */
export function zoneCleared(b: SkeletonBrain): void {
  b.mode = 'inactive';
  b.vx = 0;
  b.vz = 0;
  b.timer = 0;
  b.dazeLeft = 0;
  b.contactCooldown = 0;
}

/** True while a blaster shot can hit it: not a bone pile, not collapsing or reassembling (requirement 10.9). */
export function isShootable(b: SkeletonBrain): boolean {
  const m = b.mode;
  return m === 'walking' || m === 'knockback' || m === 'dazed' || m === 'recovering';
}

/** True only while walking with the contact cooldown over; dazed, knocked back and bone piles never hurt. */
export function canDamage(b: SkeletonBrain): boolean {
  return b.mode === 'walking' && b.contactCooldown <= 0;
}

/**
 * True when the horizontal distance to the player is under the two capsule radii plus `CONTACT_MARGIN`
 * (requirement 10.3). Says nothing about whether the skeleton may hurt: pair it with `canDamage`.
 */
export function touchesPlayer(b: SkeletonBrain, playerX: number, playerZ: number, playerRadius: number): boolean {
  const reach = SKELETON_RADIUS + playerRadius + CONTACT_MARGIN;
  const dx = b.x - playerX;
  const dz = b.z - playerZ;
  return dx * dx + dz * dz < reach * reach;
}

/** Call when the skeleton hurt the player: no new damage for `CONTACT_COOLDOWN_SECONDS`. */
export function registerContact(b: SkeletonBrain): void {
  b.contactCooldown = CONTACT_COOLDOWN_SECONDS;
}

/**
 * A blaster hit (requirements 10.4, 10.5): knockback of 1.5 m over 0.2 s away from the player, then dazed for
 * 2 s. A hit on a dazed or knocked back skeleton restarts both. Shots pass through the other modes.
 */
export function hit(b: SkeletonBrain, fromX: number, fromZ: number): void {
  if (!isShootable(b)) return;
  let dx = b.x - fromX;
  let dz = b.z - fromZ;
  const length = Math.hypot(dx, dz);
  if (length > MIN_DISTANCE) {
    dx /= length;
    dz /= length;
  } else {
    // Standing on the player: any direction will do, so take straight ahead (-Z).
    dx = 0;
    dz = -1;
  }
  b.mode = 'knockback';
  b.timer = KNOCKBACK_SECONDS;
  b.vx = dx * KNOCKBACK_SPEED;
  b.vz = dz * KNOCKBACK_SPEED;
  b.dazeLeft = DAZE_SECONDS;
}

/**
 * A correct answer reached this skeleton (requirement 10.8). An active skeleton collapses; a bone pile restarts
 * its reassemble timer; one that is already collapsing and one that is not in the zone stay as they are.
 */
export function collapse(b: SkeletonBrain): void {
  switch (b.mode) {
    case 'inactive':
    case 'collapsing':
      return;
    case 'bonePile':
      b.timer = BONE_PILE_SECONDS;
      return;
    default:
      b.mode = 'collapsing';
      b.timer = COLLAPSE_SECONDS;
      b.vx = 0;
      b.vz = 0;
      b.dazeLeft = 0;
  }
}

/**
 * Collapses every skeleton within `radius` of the player (10 m, or 8 m for the Candy Bomb), inclusive.
 * Returns how many turned into collapsing skeletons. Brains outside the radius are not touched.
 */
export function collapseInRange(brains: readonly SkeletonBrain[], px: number, pz: number, radius: number): number {
  const r2 = radius * radius;
  let collapsed = 0;
  for (let i = 0; i < brains.length; i += 1) {
    const b = brains[i]!;
    const dx = b.x - px;
    const dz = b.z - pz;
    if (dx * dx + dz * dz > r2) continue;
    const before = b.mode;
    collapse(b);
    if (b.mode === 'collapsing' && before !== 'collapsing' && before !== 'inactive') collapsed += 1;
  }
  return collapsed;
}

/**
 * Advances one skeleton by `dt` simulation seconds and writes the wanted move into `out`: walking toward the
 * player at half the player's speed, or the knockback push. Position is not changed here. Timed modes hand
 * their leftover time to the next mode, so the result does not depend on the frame length.
 */
export function step(b: SkeletonBrain, dt: number, playerX: number, playerZ: number, out: StepOut): void {
  out.moveX = 0;
  out.moveZ = 0;
  if (b.mode === 'inactive' || !(dt > 0)) return;

  if (b.contactCooldown > 0) b.contactCooldown = Math.max(0, b.contactCooldown - dt);

  let left = dt;
  for (let i = 0; i < MAX_TRANSITIONS && left > 0; i += 1) {
    switch (b.mode) {
      case 'walking':
        walkToward(b, left, playerX, playerZ, out);
        left = 0;
        break;
      case 'recovering': {
        // Walks again, but cannot hurt anyone until the safe second is over.
        const used = left < b.timer ? left : b.timer;
        walkToward(b, used, playerX, playerZ, out);
        b.timer -= used;
        left -= used;
        if (b.timer <= 0) {
          b.mode = 'walking';
          b.timer = 0;
        }
        break;
      }
      case 'knockback': {
        const used = left < b.timer ? left : b.timer;
        out.moveX += b.vx * used;
        out.moveZ += b.vz * used;
        b.timer -= used;
        left -= used;
        if (b.timer <= 0) {
          b.mode = 'dazed';
          b.timer = b.dazeLeft;
          b.dazeLeft = 0;
          b.vx = 0;
          b.vz = 0;
        }
        break;
      }
      case 'dazed':
      case 'collapsing':
      case 'bonePile':
      case 'reassembling': {
        const used = left < b.timer ? left : b.timer;
        b.timer -= used;
        left -= used;
        if (b.timer <= 0) leaveTimedMode(b);
        break;
      }
    }
  }
}

/** Timed modes that just ran out. */
function leaveTimedMode(b: SkeletonBrain): void {
  switch (b.mode) {
    case 'dazed':
      b.mode = 'walking';
      b.timer = 0;
      break;
    case 'collapsing':
      b.mode = 'bonePile';
      b.timer = BONE_PILE_SECONDS;
      break;
    case 'bonePile':
      b.mode = 'reassembling';
      b.timer = REASSEMBLE_SECONDS;
      break;
    case 'reassembling':
      b.mode = 'recovering';
      b.timer = POST_REASSEMBLE_SAFE_SECONDS;
      break;
    default:
      break;
  }
}

/** Adds the walk toward the player for `seconds` to `out`, never past the player's feet. */
function walkToward(b: SkeletonBrain, seconds: number, playerX: number, playerZ: number, out: StepOut): void {
  const dx = playerX - b.x;
  const dz = playerZ - b.z;
  // `Math.sqrt`, not `Math.hypot`: hypot is a builtin call that boxes its result on every call.
  const distance = Math.sqrt(dx * dx + dz * dz);
  if (distance <= MIN_DISTANCE) return;
  const move = Math.min(SKELETON_SPEED * seconds, distance);
  out.moveX += (dx / distance) * move;
  out.moveZ += (dz / distance) * move;
}
