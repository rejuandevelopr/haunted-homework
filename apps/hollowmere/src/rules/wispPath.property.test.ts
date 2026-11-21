import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ZONES } from './zones';
import {
  BOB_AMPLITUDE,
  createWispPath,
  sampleWispPath,
  setupWispPath,
  wispPeakSpeed,
  type WispArea,
  type WispPoint,
} from './wispPath';

/** Midnight_Mode wisp speed factor in Zones 2 to 4 (design, COULD tier table; requirement 31.2). */
const MIDNIGHT_SPEED_FACTOR = 1.3;
/** Floating point slack in meters and m/s. The path itself keeps a 5 percent margin under the cap. */
const EPS = 1e-6;
/** Frames sampled per wisp, from a random start time. */
const SAMPLES = 240;

/** The cap the game passes to `setupWispPath` for a zone (zone 0 is the Graveyard Gate). */
function zoneCap(zoneIndex: number, midnight: boolean): number {
  const base = ZONES[zoneIndex]!.wispMaxSpeed;
  return midnight && zoneIndex > 0 ? base * MIDNIGHT_SPEED_FACTOR : base;
}

const arbArea: fc.Arbitrary<WispArea> = fc.record({
  x: fc.double({ min: -60, max: 60, noNaN: true }),
  z: fc.double({ min: -60, max: 60, noNaN: true }),
  halfWidth: fc.double({ min: 0, max: 10, noNaN: true }),
  halfDepth: fc.double({ min: 0, max: 6, noNaN: true }),
  y: fc.double({ min: 0.5, max: 3, noNaN: true }),
});

const arbSeed = fc.oneof(
  fc.integer(),
  fc.integer({ min: 0, max: 0xffffffff }),
  fc.double({ min: -1e9, max: 1e9, noNaN: true }),
);

describe('wisp path properties', () => {
  // Feature: hollowmere-gameplay, Property 28: Wisps never exceed the zone drift speed
  // **Validates: Requirements 13.3, 31.2**
  it('keeps every wisp at or under the zone drift speed (x1.3 in Midnight_Mode in Zones 2 to 4) and inside the wisp area', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: ZONES.length - 1 }),
        fc.boolean(),
        arbArea,
        arbSeed,
        fc.integer({ min: 1, max: 5 }),
        fc.double({ min: 0, max: 3600, noNaN: true }),
        fc.double({ min: 1 / 240, max: 1 / 20, noNaN: true }),
        (zoneIndex, midnight, area, seed, count, start, dt) => {
          const cap = zoneCap(zoneIndex, midnight);
          if (zoneIndex === 0) expect(cap).toBeLessThanOrEqual(0.5);

          const path = createWispPath();
          const a: WispPoint = { x: 0, y: 0, z: 0 };
          const b: WispPoint = { x: 0, y: 0, z: 0 };
          const laneWidth = (2 * area.halfWidth) / count;

          for (let index = 0; index < count; index++) {
            setupWispPath(path, area, seed, index, count, cap);
            expect(wispPeakSpeed(path)).toBeLessThanOrEqual(cap + EPS);

            const laneMin = area.x - area.halfWidth + laneWidth * index;
            let t = start;
            sampleWispPath(path, t, a);
            for (let s = 0; s <= SAMPLES; s++) {
              // Inside the zone's wisp area, in its own lane, bobbing around the area height.
              expect(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z)).toBe(true);
              expect(Math.abs(a.x - area.x)).toBeLessThanOrEqual(area.halfWidth + EPS);
              expect(a.x).toBeGreaterThanOrEqual(laneMin - EPS);
              expect(a.x).toBeLessThanOrEqual(laneMin + laneWidth + EPS);
              expect(Math.abs(a.z - area.z)).toBeLessThanOrEqual(area.halfDepth + EPS);
              expect(Math.abs(a.y - area.y)).toBeLessThanOrEqual(BOB_AMPLITUDE + EPS);

              // Speed between two frames, by finite differences.
              t += dt;
              sampleWispPath(path, t, b);
              const speed = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / dt;
              expect(speed).toBeLessThanOrEqual(cap + EPS);

              a.x = b.x;
              a.y = b.y;
              a.z = b.z;
            }
          }
        },
      ),
      { numRuns: 200 },
    );
    // 200 runs of up to 5 x 240 frames each come close to Vitest's 5 s default when the whole suite
    // runs in parallel; the explicit timeout keeps the suite stable without changing the property.
  }, 30_000);
});
