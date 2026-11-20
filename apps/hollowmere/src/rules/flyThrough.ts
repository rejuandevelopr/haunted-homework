// Pure: the camera path of the title screen fly through (requirement 4.2). No DOM, no three.js.
// The camera glides down Market Street along a fixed Catmull-Rom spline, looking where it goes, and
// starts again after `FLY_THROUGH_SECONDS`. `flyThroughPose` writes into a preallocated pose and
// allocates nothing, so it can run in the frame loop.

/** Seconds for one pass through the street. The pass then starts again. */
export const FLY_THROUGH_SECONDS = 48;

/** Camera height in meters: a little above the player's eye, so the rooftops and the moon frame the shot. */
export const FLY_THROUGH_EYE = 1.75;

/** Control points on the street floor plan, x then z, from the graveyard gate end toward the moon. */
const POINT_X: readonly number[] = [0, -1.3, 1.2, -0.9, 0.9, 0];
const POINT_Z: readonly number[] = [17, 10.5, 4, -3, -10, -16];

/** The pose the camera takes. `yaw` 0 looks down -Z and a positive yaw turns left; `pitch` is up. */
export interface CameraPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export function createCameraPose(): CameraPose {
  return { x: 0, y: FLY_THROUGH_EYE, z: 0, yaw: 0, pitch: 0 };
}

/** The camera looks this far above the horizon (radians), so the moon stays in the gap above the street end. */
const BASE_PITCH = (5 * Math.PI) / 180;
const SWAY_SECONDS = 9;

function at(values: readonly number[], index: number): number {
  const last = values.length - 1;
  return values[index < 0 ? 0 : index > last ? last : index] ?? 0;
}

/** Catmull-Rom position on the segment p1 to p2. */
function position(p0: number, p1: number, p2: number, p3: number, f: number): number {
  const f2 = f * f;
  const f3 = f2 * f;
  return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
}

/** Catmull-Rom direction (derivative) on the segment p1 to p2. */
function direction(p0: number, p1: number, p2: number, p3: number, f: number): number {
  const f2 = f * f;
  return 0.5 * (-p0 + p2 + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * f + 3 * (-p0 + 3 * p1 - 3 * p2 + p3) * f2);
}

/**
 * The camera pose `elapsedSeconds` into the fly through. Time that is negative or not finite counts as 0.
 * Writes into `out` and returns it.
 */
export function flyThroughPose(elapsedSeconds: number, out: CameraPose): CameraPose {
  const seconds = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 0;
  const phase = (seconds % FLY_THROUGH_SECONDS) / FLY_THROUGH_SECONDS;
  const segments = POINT_X.length - 1;
  const u = phase * segments;
  const i = Math.min(segments - 1, Math.floor(u));
  const f = u - i;

  const x0 = at(POINT_X, i - 1);
  const x1 = at(POINT_X, i);
  const x2 = at(POINT_X, i + 1);
  const x3 = at(POINT_X, i + 2);
  const z0 = at(POINT_Z, i - 1);
  const z1 = at(POINT_Z, i);
  const z2 = at(POINT_Z, i + 1);
  const z3 = at(POINT_Z, i + 2);

  const sway = Math.sin((seconds / SWAY_SECONDS) * 2 * Math.PI);
  out.x = position(x0, x1, x2, x3, f);
  out.z = position(z0, z1, z2, z3, f);
  out.y = FLY_THROUGH_EYE + 0.05 * sway;
  // Forward is (-sin yaw, -cos yaw), so yaw = atan2(-dx, -dz).
  out.yaw = Math.atan2(-direction(x0, x1, x2, x3, f), -direction(z0, z1, z2, z3, f));
  out.pitch = BASE_PITCH + (1.5 * Math.PI * sway) / 180;
  return out;
}
