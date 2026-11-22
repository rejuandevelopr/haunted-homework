import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAX_ENEMIES_TOTAL,
  SPAWN_INTERVAL_SECONDS,
  createDirector,
  startZone,
  step,
} from './enemyDirector';
import { COLLAPSE_RADIUS, collapseInRange, createBrain, spawn, step as stepBrain, type StepOut } from './skeletonBrain';
import { ZONES } from './zones';

/** Float slack in seconds. */
const EPS = 1e-9;

type Op =
  | { kind: 'time'; dt: number }
  | { kind: 'collapse' }
  | { kind: 'zone'; zone: number; relaxed: boolean };

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 8,
    arbitrary: fc.record({
      kind: fc.constant('time' as const),
      dt: fc.oneof(fc.double({ min: 0, max: 0.1, noNaN: true }), fc.double({ min: 0, max: 20, noNaN: true })),
    }),
  },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('collapse' as const) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('zone' as const),
      zone: fc.integer({ min: 0, max: ZONES.length - 1 }),
      relaxed: fc.boolean(),
    }),
  },
);

describe('enemy director properties', () => {
  // Feature: hollowmere-gameplay, Property 17: The enemy director respects caps and the spawn interval
  // **Validates: Requirements 10.1, 10.14, 13.4, 23.5, 27.2**
  it('never exceeds the zone cap, spawns nothing in Zone 1 or Relaxed_Mode and spaces spawns by 8 seconds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: ZONES.length - 1 }),
        fc.boolean(),
        fc.array(arbOp, { minLength: 1, maxLength: 80 }),
        (firstZone, firstRelaxed, ops) => {
          const d = createDirector();
          // A pool as large as the most enemies allowed; unspawned ones stay inactive.
          const pool = Array.from({ length: MAX_ENEMIES_TOTAL + 1 }, createBrain);
          const out: StepOut = { moveX: 0, moveZ: 0 };
          let zone = ZONES[firstZone]!;
          let relaxed = firstRelaxed;
          startZone(d, zone, relaxed);
          let zoneStart = 0;
          let now = 0;
          let lastSpawn: number | undefined;
          let spawnsThisZone = 0;

          const check = (): void => {
            const wanted = relaxed ? 0 : zone.skeletonCap;
            expect(d.cap).toBe(wanted);
            // Requirement 10.1: never more than the cap, bone piles and reassembling ones included.
            expect(d.alive).toBeLessThanOrEqual(d.cap);
            expect(d.alive).toBeLessThanOrEqual(MAX_ENEMIES_TOTAL);
            const inZone = pool.filter((b) => b.mode !== 'inactive').length;
            expect(inZone).toBe(d.alive);
            // Requirements 10.14, 13.4, 27.2: no skeletons in Zone 1 and in Relaxed_Mode.
            if (zone.skeletonCap === 0 || relaxed) expect(d.alive).toBe(0);
          };
          check();

          for (const op of ops) {
            if (op.kind === 'time') {
              const spawned = step(d, op.dt);
              now += op.dt;
              for (const b of pool) stepBrain(b, op.dt, 0, 0, out);
              if (spawned) {
                const slot = pool.find((b) => b.mode === 'inactive');
                expect(slot).toBeDefined();
                spawn(slot!, 5, 5);
                spawnsThisZone += 1;
                // Requirement 10.1: a spawn is at least 8 s after the previous one and after the zone start.
                if (lastSpawn !== undefined) expect(now - lastSpawn).toBeGreaterThanOrEqual(SPAWN_INTERVAL_SECONDS - EPS);
                expect(now - zoneStart).toBeGreaterThanOrEqual(SPAWN_INTERVAL_SECONDS - EPS);
                lastSpawn = now;
                // The zone cap decided that this one was allowed.
                expect(spawnsThisZone).toBeLessThanOrEqual(d.cap);
              }
            } else if (op.kind === 'collapse') {
              // A correct answer: bone piles stay alive.
              collapseInRange(pool, 0, 0, COLLAPSE_RADIUS);
            } else {
              zone = ZONES[op.zone]!;
              relaxed = op.relaxed;
              startZone(d, zone, relaxed);
              for (const b of pool) b.mode = 'inactive';
              zoneStart = now;
              spawnsThisZone = 0;
            }
            check();
          }
        },
      ),
      { numRuns: 200 },
    );
  }, 30_000);
});

describe('enemy director examples', () => {
  it('spawns the first skeleton after one interval and then waits at the cap', () => {
    const d = createDirector();
    startZone(d, ZONES[1], false);
    expect(d.cap).toBe(3);
    expect(step(d, 7.9)).toBe(false);
    expect(step(d, 0.2)).toBe(true);
    expect(d.alive).toBe(1);
    expect(step(d, 7.9)).toBe(false);
    expect(step(d, 0.2)).toBe(true);
    expect(step(d, 8)).toBe(true);
    expect(d.alive).toBe(3);
    expect(step(d, 100)).toBe(false);
    expect(d.alive).toBe(3);
  });

  it('never spawns in Zone 1 or in Relaxed_Mode', () => {
    const zone1 = createDirector();
    startZone(zone1, ZONES[0], false);
    const relaxed = createDirector();
    startZone(relaxed, ZONES[1], true);
    for (let i = 0; i < 100; i += 1) {
      expect(step(zone1, 1)).toBe(false);
      expect(step(relaxed, 1)).toBe(false);
    }
  });
});
