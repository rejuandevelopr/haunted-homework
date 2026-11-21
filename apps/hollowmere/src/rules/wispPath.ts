// Pure: the drift path of one Answer Wisp (design 5.2 Answer Wisps, Motion; requirement 13.3).
// Each wisp drifts on a seeded Lissajous curve inside its lane of the zone's wisp area and bobs
// up and down. The speed along the path never exceeds the cap the caller passes in, which is
// `ZONES[zone].wispMaxSpeed` from zones.ts.
//
// Two steps, like the other per frame rule modules:
//   setupWispPath  once per wisp when a question is presented (writes into a path struct)
//   sampleWispPath every frame (writes into a caller owned point, allocates nothing)
// No DOM, no three.js. A three.js Vector3 can be passed as the output point.
import { nextRandom, seedToState } from '@hlk/kit';

/** The zone's wisp area, same shape as `ZoneWorldDef.wispArea`. Width is along x, depth along z. */
export interface WispArea {
  /** Center x in meters. */
  readonly x: number;
  /** Center z in meters. */
  readonly z: number;
  /** Half the extent along x in meters. */
  readonly halfWidth: number;
  /** Half the extent along z in meters. */
  readonly halfDepth: number;
  /** Float height of the wisps in meters. They bob `BOB_AMPLITUDE` above and below it. */
  readonly y: number;
}

/** A writable point. A three.js `Vector3` fits. */
export interface WispPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * One wisp's path: `center + amplitude * sin(frequency * t + phase)` on each axis.
 * Created once with `createWispPath` and filled in place by `setupWispPath`.
 */
export interface WispPath {
  centerX: number;
  centerY: number;
  centerZ: number;
  ampX: number;
  ampY: number;
  ampZ: number;
  /** Angular frequencies in rad per second. */
  freqX: number;
  freqY: number;
  freqZ: number;
  phaseX: number;
  phaseY: number;
  phaseZ: number;
}

/** Bob height above and below `WispArea.y`, in meters. */
export const BOB_AMPLITUDE = 0.15;
/** Share of a lane (and of the depth) the drift may use, so neighbouring wisps keep a gap. */
export const LANE_FILL = 0.8;
/** The upper bound of the path speed is set to this share of the cap, so rounding never crosses it. */
export const SPEED_FILL = 0.95;
/** Fastest x frequency in rad per second, so a wisp in a small area drifts calmly instead of jittering. */
export const MAX_ANGULAR_SPEED = 1.5;

/** z to x frequency ratios. Small whole number ratios give the closed Lissajous loops. */
const LISSAJOUS_RATIOS: readonly number[] = [2 / 3, 3 / 4, 4 / 3, 3 / 2];
/** The bob runs 1.6 to 2.4 times the x frequency. */
const BOB_RATIO_MIN = 1.6;
const BOB_RATIO_SPAN = 0.8;
const TWO_PI = Math.PI * 2;
/** Spreads wisp indices over the generator state space (golden ratio constant). */
const INDEX_MIX = 0x9e3779b9;

/** An empty path: the wisp sits still at the origin until `setupWispPath` fills it. */
export function createWispPath(): WispPath {
  return {
    centerX: 0,
    centerY: 0,
    centerZ: 0,
    ampX: 0,
    ampY: 0,
    ampZ: 0,
    freqX: 0,
    freqY: 0,
    freqZ: 0,
    phaseX: 0,
    phaseY: 0,
    phaseZ: 0,
  };
}

function nonNegative(n: number): number {
  return n > 0 ? n : 0;
}

/**
 * Fills `path` for wisp `index` of `count` in `area`. The same seed, index, count, area and cap
 * always give the same path.
 *
 * The area is split into `count` lanes along x and the wisp drifts in lane `index`, so wisps
 * never overlap. Its speed along the path is at most `maxSpeed` meters per second.
 *
 * @param seed Any number, for example the run seed plus the question number.
 * @param index Wisp index, clamped to `0..count - 1`.
 * @param count Wisps of the question, at least 1.
 * @param maxSpeed Speed cap in m/s: `ZONES[zone].wispMaxSpeed`. 0 or less keeps the wisp still.
 */
export function setupWispPath(
  path: WispPath,
  area: WispArea,
  seed: number,
  index: number,
  count: number,
  maxSpeed: number,
): void {
  const n = count >= 1 ? Math.floor(count) : 1;
  const i = index <= 0 ? 0 : index >= n - 1 ? n - 1 : Math.floor(index);
  const halfWidth = nonNegative(area.halfWidth);
  const halfDepth = nonNegative(area.halfDepth);
  const laneHalf = halfWidth / n;

  path.centerX = area.x - halfWidth + laneHalf * (2 * i + 1);
  path.centerY = area.y;
  path.centerZ = area.z;
  path.ampX = laneHalf * LANE_FILL;
  path.ampY = BOB_AMPLITUDE;
  path.ampZ = halfDepth * LANE_FILL;

  let state = seedToState(seedToState(seed) ^ Math.imul(i + 1, INDEX_MIX));
  let draw = nextRandom(state);
  state = draw.state;
  path.phaseX = draw.value * TWO_PI;
  draw = nextRandom(state);
  state = draw.state;
  path.phaseY = draw.value * TWO_PI;
  draw = nextRandom(state);
  state = draw.state;
  path.phaseZ = draw.value * TWO_PI;
  draw = nextRandom(state);
  state = draw.state;
  const ratioZ = LISSAJOUS_RATIOS[Math.floor(draw.value * LISSAJOUS_RATIOS.length)] ?? 1;
  draw = nextRandom(state);
  const ratioY = BOB_RATIO_MIN + draw.value * BOB_RATIO_SPAN;

  // Frequencies for an x frequency of 1 rad/s, then scaled so the speed bound meets the cap.
  // Scaling every frequency by the same factor keeps the shape of the curve.
  const vx = path.ampX;
  const vy = path.ampY * ratioY;
  const vz = path.ampZ * ratioZ;
  const bound = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const cap = maxSpeed > 0 ? maxSpeed * SPEED_FILL : 0;
  let scale = bound > 0 ? cap / bound : 0;
  if (scale > MAX_ANGULAR_SPEED) scale = MAX_ANGULAR_SPEED;

  path.freqX = scale;
  path.freqY = scale * ratioY;
  path.freqZ = scale * ratioZ;
}

/**
 * Writes the wisp position at time `t` into `out`. Allocation free, safe to call every frame.
 *
 * @param t Simulation seconds since the wisp appeared, so slow motion slows the drift too.
 */
export function sampleWispPath(path: WispPath, t: number, out: WispPoint): void {
  out.x = path.centerX + path.ampX * Math.sin(path.freqX * t + path.phaseX);
  out.y = path.centerY + path.ampY * Math.sin(path.freqY * t + path.phaseY);
  out.z = path.centerZ + path.ampZ * Math.sin(path.freqZ * t + path.phaseZ);
}

/** The upper bound of the wisp's speed along its path, in m/s. Never above the cap of `setupWispPath`. */
export function wispPeakSpeed(path: WispPath): number {
  const vx = path.ampX * path.freqX;
  const vy = path.ampY * path.freqY;
  const vz = path.ampZ * path.freqZ;
  return Math.sqrt(vx * vx + vy * vy + vz * vz);
}
