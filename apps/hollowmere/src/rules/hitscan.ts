// Pure: hitscan against sphere targets and the digit key target pick (design 3.10).
// No DOM, no three.js. The set is a struct of typed arrays made once, so neither `firstHit` nor
// `nthFromLeft` allocates. The wall distance comes from the BVH raycast in the caller.

export const MAX_TARGETS = 32;

/** What a target is. Plain object, no enum syntax. */
export const TargetKind = { Wisp: 1, Candle: 2, LeftSpirit: 3, RightSpirit: 4, Skeleton: 5, Boss: 6 } as const;
export type TargetKind = (typeof TargetKind)[keyof typeof TargetKind];

export interface TargetSet {
  /** Entries 0 to `count - 1` are live. */
  count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly radius: Float32Array;
  readonly kind: Uint8Array;
  /** Index inside its owner (option index, candle index, pool slot). */
  readonly ref: Uint16Array;
  /** Written by the view after projection to the screen. */
  readonly screenX: Float32Array;
  readonly onScreen: Uint8Array;
  /**
   * What the digit keys can do with the target: 0 not a digit target, 1 a digit target counted by screen
   * position from the left (wisps, candles), `fixedDigit(k)` a digit target that always answers digit key k.
   */
  readonly answerTarget: Uint8Array;
}

/** The `answerTarget` value of a target that always answers digit key `k` (1 or more), whatever its place on screen. */
export function fixedDigit(k: number): number {
  return k + 1;
}

export function createTargetSet(): TargetSet {
  return {
    count: 0,
    x: new Float32Array(MAX_TARGETS),
    y: new Float32Array(MAX_TARGETS),
    z: new Float32Array(MAX_TARGETS),
    radius: new Float32Array(MAX_TARGETS),
    kind: new Uint8Array(MAX_TARGETS),
    ref: new Uint16Array(MAX_TARGETS),
    screenX: new Float32Array(MAX_TARGETS),
    onScreen: new Uint8Array(MAX_TARGETS),
    answerTarget: new Uint8Array(MAX_TARGETS),
  };
}

/**
 * Index of the closest sphere that the ray enters before `wallDistance`, or -1.
 * The direction must be a unit vector. A ray that starts inside a sphere enters it at distance 0.
 * A sphere behind the origin is a miss. On equal distances the lower index wins.
 * Pass `Infinity` as `wallDistance` when no wall is in the way.
 */
export function firstHit(
  set: TargetSet,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  wallDistance: number,
): number {
  let best = -1;
  let bestT = wallDistance;
  const n = set.count < MAX_TARGETS ? set.count : MAX_TARGETS;
  for (let i = 0; i < n; i++) {
    const r = set.radius[i]!;
    const lx = ox - set.x[i]!;
    const ly = oy - set.y[i]!;
    const lz = oz - set.z[i]!;
    const b = lx * dx + ly * dy + lz * dz;
    const disc = b * b - (lx * lx + ly * ly + lz * lz - r * r);
    if (disc < 0) continue;
    const root = Math.sqrt(disc);
    let t = -b - root;
    if (t < 0) {
      if (-b + root < 0) continue; // the sphere is behind the origin
      t = 0; // the origin is inside the sphere
    }
    if (t < bestT) {
      bestT = t;
      best = i;
    }
  }
  return best;
}

// Scratch for `nthFromLeft`, allocated once.
const sortBuffer = new Uint8Array(MAX_TARGETS);

/**
 * The Nth answer target counted from the left of the screen, or -1 (requirements 5.7 and 9.9).
 * `n` is 1 based. Only entries with `answerTarget` and `onScreen` set count. Ties in `screenX` go to the lower index.
 * An entry made with `fixedDigit(k)` answers key k and is left out of the counting by screen position.
 */
export function nthFromLeft(set: TargetSet, n: number): number {
  if (!Number.isInteger(n) || n < 1) return -1;
  const total = set.count < MAX_TARGETS ? set.count : MAX_TARGETS;
  let size = 0;
  for (let i = 0; i < total; i++) {
    const kind = set.answerTarget[i]!;
    if (kind === 0 || set.onScreen[i] !== 1) continue;
    if (kind !== 1) {
      if (kind === fixedDigit(n)) return i;
      continue;
    }
    const key = set.screenX[i]!;
    let j = size;
    while (j > 0 && set.screenX[sortBuffer[j - 1]!]! > key) {
      sortBuffer[j] = sortBuffer[j - 1]!;
      j--;
    }
    sortBuffer[j] = i;
    size++;
  }
  return n <= size ? sortBuffer[n - 1]! : -1;
}
