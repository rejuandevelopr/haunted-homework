import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_TARGETS, TargetKind, createTargetSet, firstHit, fixedDigit, nthFromLeft, type TargetSet } from './hitscan';

interface Sphere {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly r: number;
}

const f32 = (min: number, max: number) =>
  fc.float({ min: Math.fround(min), max: Math.fround(max), noNaN: true, noDefaultInfinity: true });

const arbSphere: fc.Arbitrary<Sphere> = fc.record({ x: f32(-20, 20), y: f32(-20, 20), z: f32(-20, 20), r: f32(0.1, 3) });

const arbUnitDir: fc.Arbitrary<readonly [number, number, number]> = fc
  .tuple(f32(-1, 1), f32(-1, 1), f32(-1, 1))
  .filter(([x, y, z]) => x * x + y * y + z * z > 0.05)
  .map(([x, y, z]) => {
    const len = Math.hypot(x, y, z);
    return [x / len, y / len, z / len] as const;
  });

function fillSpheres(spheres: readonly Sphere[]): TargetSet {
  const set = createTargetSet();
  spheres.forEach((s, i) => {
    set.x[i] = s.x;
    set.y[i] = s.y;
    set.z[i] = s.z;
    set.radius[i] = s.r;
    set.kind[i] = TargetKind.Wisp;
  });
  set.count = spheres.length;
  return set;
}

/** Brute force reference by the closest point of approach (a different derivation than the module's quadratic). */
function referenceFirstHit(
  set: TargetSet,
  o: readonly [number, number, number],
  d: readonly [number, number, number],
  wall: number,
): number {
  let best = -1;
  let bestT = wall;
  for (let i = 0; i < set.count; i++) {
    const cx = set.x[i]! - o[0];
    const cy = set.y[i]! - o[1];
    const cz = set.z[i]! - o[2];
    const tca = cx * d[0] + cy * d[1] + cz * d[2];
    const dist2 = cx * cx + cy * cy + cz * cz - tca * tca;
    const r = set.radius[i]!;
    if (dist2 > r * r) continue;
    const thc = Math.sqrt(r * r - dist2);
    if (tca + thc < 0) continue;
    const t = Math.max(0, tca - thc);
    if (t < bestT) {
      bestT = t;
      best = i;
    }
  }
  return best;
}

describe('hitscan properties', () => {
  // Feature: hollowmere-gameplay, Property 22: Hitscan returns the closest unblocked target
  // **Validates: Requirements 5.2, 5.3**
  it('firstHit matches a brute force reference for any spheres, ray and wall distance', () => {
    fc.assert(
      fc.property(
        fc.array(arbSphere, { maxLength: 16 }),
        fc.tuple(f32(-10, 10), f32(-10, 10), f32(-10, 10)),
        arbUnitDir,
        fc.oneof(f32(0, 60), fc.constant(Number.POSITIVE_INFINITY)),
        (spheres, origin, dir, wall) => {
          const set = fillSpheres(spheres);
          const got = firstHit(set, origin[0], origin[1], origin[2], dir[0], dir[1], dir[2], wall);
          expect(got).toBe(referenceFirstHit(set, origin, dir, wall));
        },
      ),
      { numRuns: 400 },
    );
  });

  // Feature: hollowmere-gameplay, Property 22: Hitscan returns the closest unblocked target
  // **Validates: Requirements 5.2, 5.3**
  it('aiming at the center of a sphere hits it unless a wall or a nearer sphere is in the way', () => {
    fc.assert(
      fc.property(arbSphere, arbUnitDir, f32(3, 30), (s, dir, dist) => {
        // Put one sphere on the ray at `dist` meters from the origin.
        const set = fillSpheres([{ x: dir[0] * dist, y: dir[1] * dist, z: dir[2] * dist, r: Math.min(s.r, 2) }]);
        expect(firstHit(set, 0, 0, 0, dir[0], dir[1], dir[2], Number.POSITIVE_INFINITY)).toBe(0);
        // A wall closer than the sphere's near side blocks the shot.
        expect(firstHit(set, 0, 0, 0, dir[0], dir[1], dir[2], dist - 2.5)).toBe(-1);
        // The opposite direction misses.
        expect(firstHit(set, 0, 0, 0, -dir[0], -dir[1], -dir[2], Number.POSITIVE_INFINITY)).toBe(-1);
      }),
      { numRuns: 200 },
    );
  });
});

describe('nthFromLeft properties', () => {
  const arbTarget = fc.record({
    // Quarter steps make equal screenX values common, so the tie rule is exercised.
    screenX: fc.integer({ min: -8, max: 8 }).map((n) => n / 4),
    onScreen: fc.boolean(),
    answerTarget: fc.boolean(),
    kind: fc.integer({ min: 1, max: 6 }),
  });

  // Feature: hollowmere-gameplay, Property 23: Digit keys pick the Nth answer target from the left
  // **Validates: Requirements 5.7, 9.9**
  it('returns the Nth on screen answer target sorted by screenX, or -1', () => {
    fc.assert(
      fc.property(fc.array(arbTarget, { maxLength: MAX_TARGETS }), fc.integer({ min: 1, max: 8 }), (targets, n) => {
        const set = createTargetSet();
        targets.forEach((t, i) => {
          set.screenX[i] = t.screenX;
          set.onScreen[i] = t.onScreen ? 1 : 0;
          set.answerTarget[i] = t.answerTarget ? 1 : 0;
          set.kind[i] = t.kind;
        });
        set.count = targets.length;

        const expected = targets
          .map((t, i) => ({ ...t, i }))
          .filter((t) => t.answerTarget && t.onScreen)
          .sort((a, b) => a.screenX - b.screenX || a.i - b.i);
        expect(nthFromLeft(set, n)).toBe(expected[n - 1]?.i ?? -1);
      }),
      { numRuns: 300 },
    );
  });
});

describe('hitscan unit', () => {
  it('ignores entries at or past count', () => {
    const set = fillSpheres([{ x: 0, y: 0, z: -10, r: 1 }]);
    set.x[1] = 0;
    set.y[1] = 0;
    set.z[1] = -5;
    set.radius[1] = 1;
    expect(firstHit(set, 0, 0, 0, 0, 0, -1, Number.POSITIVE_INFINITY)).toBe(0);
    set.count = 2;
    expect(firstHit(set, 0, 0, 0, 0, 0, -1, Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('nthFromLeft rejects n below 1 and non integers', () => {
    const set = createTargetSet();
    set.onScreen[0] = 1;
    set.answerTarget[0] = 1;
    set.count = 1;
    expect(nthFromLeft(set, 1)).toBe(0);
    expect(nthFromLeft(set, 0)).toBe(-1);
    expect(nthFromLeft(set, 1.5)).toBe(-1);
    expect(nthFromLeft(set, 2)).toBe(-1);
  });
});

describe('nthFromLeft with fixed digit targets', () => {
  it('a fixed digit target answers its own key whatever its screen position, and is left out of the screen count', () => {
    const set = createTargetSet();
    // Entry 0 is fixed to key 3 and sits farthest left. Entries 1 and 2 count by screen position.
    const entries: readonly [number, number][] = [
      [-0.9, fixedDigit(3)],
      [0.2, 1],
      [0.6, 1],
    ];
    entries.forEach(([screenX, answerTarget], i) => {
      set.kind[i] = TargetKind.Wisp;
      set.screenX[i] = screenX;
      set.onScreen[i] = 1;
      set.answerTarget[i] = answerTarget;
    });
    set.count = 3;
    expect(nthFromLeft(set, 3)).toBe(0);
    expect(nthFromLeft(set, 1)).toBe(1);
    expect(nthFromLeft(set, 2)).toBe(2);
    set.onScreen[0] = 0;
    expect(nthFromLeft(set, 3)).toBe(-1);
  });
});
