/**
 * Pure movement math for the player controller. Plain numbers only (no three.js,
 * no DOM), so every function is allocation free and easy to test.
 */

/** Capsule radius and height in meters (design.md, Collision). */
export const PLAYER_RADIUS = 0.35;
export const PLAYER_HEIGHT = 1.7;
/** Eye height above the feet. */
export const EYE_HEIGHT = 1.6;
/** Walking speed in m/s. */
export const WALK_SPEED = 4.2;
/** How fast the velocity follows the wish velocity (1/s). Higher is snappier. */
export const ACCELERATION = 14;
/** How fast the eye follows the ground height (1/s), so a curb is a quick step, not a pop. */
export const GROUND_FOLLOW = 18;
/** Radians per pixel of mouse movement. */
export const LOOK_SENSITIVITY = 0.0022;
/** Arrow key turning in radians per second: 90 degrees, so the game plays without a mouse (requirement 5.6). */
export const TURN_RATE = Math.PI / 2;
/** Looking straight up or down is blocked a little short of vertical. */
export const MAX_PITCH = (85 * Math.PI) / 180;
/** Longest frame the controller simulates. A stall never turns into one huge step. */
export const MAX_DELTA = 0.05;
/** Longest distance moved between two collision checks. Less than the radius, so no tunneling. */
export const MAX_STEP = 0.12;

/** Walkable rectangle on the ground plane, in meters. The player center stays inside it. */
export interface WalkBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** A 2D horizontal vector (x, z). Reused by callers to avoid allocations. */
export interface Vec2 {
  x: number;
  z: number;
}

/**
 * Clamps one axis so a body of radius `margin` stays between `min` and `max`.
 * If the gap is narrower than the body, the body is centered in it.
 */
export function clampAxis(value: number, min: number, max: number, margin: number): number {
  const lo = min + margin;
  const hi = max - margin;
  if (lo > hi) return (min + max) / 2;
  return value < lo ? lo : value > hi ? hi : value;
}

/** Clamps a pitch (radians) to the look limits. */
export function clampPitch(pitch: number): number {
  return pitch < -MAX_PITCH ? -MAX_PITCH : pitch > MAX_PITCH ? MAX_PITCH : pitch;
}

/**
 * Horizontal wish direction for a yaw. `forward` and `strafe` are -1..1 (forward is
 * W, strafe right is D). The camera looks down -Z at yaw 0 and turns counter
 * clockwise with a positive yaw. The result has length at most 1, so walking
 * diagonally is not faster.
 */
export function wishDirection(yaw: number, forward: number, strafe: number, out: Vec2): Vec2 {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let x = -sin * forward + cos * strafe;
  let z = -cos * forward - sin * strafe;
  // `Math.sqrt`, not `Math.hypot`: hypot is a builtin call that boxes its result on every call.
  const length = Math.sqrt(x * x + z * z);
  if (length > 1) {
    x /= length;
    z /= length;
  }
  out.x = x;
  out.z = z;
  return out;
}

/** Frame rate independent smoothing factor (0..1) for exponential approach at `rate` per second. */
export function dampFactor(rate: number, deltaSeconds: number): number {
  return 1 - Math.exp(-rate * deltaSeconds);
}

/** Key codes (KeyboardEvent.code, so any keyboard layout works) that walk. */
export const MOVE_KEYS = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
} as const;

/** Move axes from the held keys. `x` is forward (+1 W, -1 S), `z` is strafe (+1 D, -1 A). */
export function moveAxes(held: ReadonlySet<string>, out: Vec2): Vec2 {
  out.x = (held.has(MOVE_KEYS.forward) ? 1 : 0) - (held.has(MOVE_KEYS.back) ? 1 : 0);
  out.z = (held.has(MOVE_KEYS.right) ? 1 : 0) - (held.has(MOVE_KEYS.left) ? 1 : 0);
  return out;
}

/** Number of collision sub steps needed to move `distance` in pieces of at most `MAX_STEP`. */
export function stepCount(distance: number): number {
  return distance <= MAX_STEP ? 1 : Math.ceil(distance / MAX_STEP);
}
