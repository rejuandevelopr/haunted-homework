import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BONE_PILE_SECONDS,
  COLLAPSE_SECONDS,
  CONTACT_COOLDOWN_SECONDS,
  DAZE_SECONDS,
  KNOCKBACK_DISTANCE,
  KNOCKBACK_SECONDS,
  POST_REASSEMBLE_SAFE_SECONDS,
  REASSEMBLE_SECONDS,
  canDamage,
  collapse,
  collapseInRange,
  createBrain,
  hit,
  isShootable,
  registerContact,
  spawn,
  step,
  zoneCleared,
  type SkeletonBrain,
  type SkeletonMode,
  type StepOut,
} from './skeletonBrain';

/** Float slack when a check lands next to a mode boundary, in seconds. */
const EDGE = 1e-6;
/** Float slack for distances and durations, in meters and seconds. */
const EPS = 1e-6;

type Op =
  | { kind: 'hit'; angle: number; distance: number }
  | { kind: 'collapse' }
  | { kind: 'step'; dt: number; playerX: number; playerZ: number };

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('hit' as const), angle: fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), distance: fc.double({ min: 0.5, max: 20, noNaN: true }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('collapse' as const) }) },
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constant('step' as const),
      dt: fc.oneof(fc.double({ min: 0.001, max: 0.1, noNaN: true }), fc.double({ min: 0.001, max: 3, noNaN: true })),
      playerX: fc.double({ min: -30, max: 30, noNaN: true }),
      playerZ: fc.double({ min: -30, max: 30, noNaN: true }),
    }),
  },
);

/** Which timed chain of modes the skeleton is on, counted from `anchor` (sim seconds). */
type Chain = { kind: 'none' } | { kind: 'hit'; anchor: number; dirX: number; dirZ: number } | { kind: 'collapse'; anchor: number };

/** The mode a chain gives `elapsed` seconds after its anchor, or undefined within `EDGE` of a boundary. */
function expectedMode(chain: Chain, now: number): SkeletonMode | undefined {
  if (chain.kind === 'none') return 'walking';
  const elapsed = now - chain.anchor;
  const bounds: [number, SkeletonMode][] =
    chain.kind === 'hit'
      ? [
          [KNOCKBACK_SECONDS, 'knockback'],
          [KNOCKBACK_SECONDS + DAZE_SECONDS, 'dazed'],
        ]
      : [
          [COLLAPSE_SECONDS, 'collapsing'],
          [COLLAPSE_SECONDS + BONE_PILE_SECONDS, 'bonePile'],
          [COLLAPSE_SECONDS + BONE_PILE_SECONDS + REASSEMBLE_SECONDS, 'reassembling'],
          [COLLAPSE_SECONDS + BONE_PILE_SECONDS + REASSEMBLE_SECONDS + POST_REASSEMBLE_SAFE_SECONDS, 'recovering'],
        ];
  for (const [end, mode] of bounds) {
    if (Math.abs(elapsed - end) < EDGE) return undefined;
    if (elapsed < end) return mode;
  }
  return 'walking';
}

describe('skeleton brain properties', () => {
  // Feature: hollowmere-gameplay, Property 15: Skeletons follow the state machine and are never removed by the blaster
  // **Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.7, 10.9, 10.10**
  it('follows the state machine for any hits, collapses and time steps, and only zoneCleared removes it', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -30, max: 30, noNaN: true }),
        fc.double({ min: -30, max: 30, noNaN: true }),
        fc.array(arbOp, { minLength: 1, maxLength: 60 }),
        (startX, startZ, ops) => {
          const b = createBrain();
          spawn(b, startX, startZ);
          const out: StepOut = { moveX: 0, moveZ: 0 };
          let chain: Chain = { kind: 'none' };
          let now = 0;
          let lastContact = -Infinity;
          // Position as the view would leave it with no colliders in the way.
          let hitStartX = 0;
          let hitStartZ = 0;

          for (const op of ops) {
            if (op.kind === 'hit') {
              const fromX = b.x + Math.cos(op.angle) * op.distance;
              const fromZ = b.z + Math.sin(op.angle) * op.distance;
              const shootable = isShootable(b);
              const before = b.mode;
              hit(b, fromX, fromZ);
              if (shootable) {
                // Requirements 10.4, 10.5: knockback away from the player, daze restarts.
                expect(b.mode).toBe('knockback');
                chain = { kind: 'hit', anchor: now, dirX: -Math.cos(op.angle), dirZ: -Math.sin(op.angle) };
                hitStartX = b.x;
                hitStartZ = b.z;
              } else {
                // Requirement 10.9: shots pass through bone piles and the modes around them.
                expect(b.mode).toBe(before);
              }
            } else if (op.kind === 'collapse') {
              const before = b.mode;
              collapse(b);
              if (before === 'bonePile') {
                chain = { kind: 'collapse', anchor: now - COLLAPSE_SECONDS };
                expect(b.mode).toBe('bonePile');
              } else if (before !== 'collapsing') {
                chain = { kind: 'collapse', anchor: now };
                expect(b.mode).toBe('collapsing');
              }
            } else {
              step(b, op.dt, op.playerX, op.playerZ, out);
              now += op.dt;
              // Moves are only allowed while walking, recovering or in the first 0.2 s of a knockback.
              b.x += out.moveX;
              b.z += out.moveZ;
              if (canDamage(b)) {
                // Requirement 10.6: two damage events of one skeleton are at least 1.5 s apart.
                expect(now - lastContact).toBeGreaterThanOrEqual(CONTACT_COOLDOWN_SECONDS - EPS);
                registerContact(b);
                lastContact = now;
              }
            }

            // Requirement 10.7: the blaster, collapses and time never remove a skeleton.
            expect(b.mode).not.toBe('inactive');

            const expected = expectedMode(chain, now);
            if (expected !== undefined) expect(b.mode).toBe(expected);

            // Requirement 10.9: a bone pile is neither shootable nor harmful; so are the modes around it.
            if (b.mode === 'bonePile' || b.mode === 'collapsing' || b.mode === 'reassembling') {
              expect(isShootable(b)).toBe(false);
              expect(canDamage(b)).toBe(false);
            }
            // Requirement 10.3: no damage while knocked back, dazed or recovering.
            if (b.mode !== 'walking') expect(canDamage(b)).toBe(false);
            expect(b.timer).toBeGreaterThanOrEqual(0);

            if (chain.kind === 'hit' && expected !== undefined && now - chain.anchor < KNOCKBACK_SECONDS + DAZE_SECONDS - EDGE) {
              // 1.5 m away from the player over 0.2 s, then it stays in place until the daze is over.
              const fraction = Math.min(1, (now - chain.anchor) / KNOCKBACK_SECONDS);
              expect(b.x - hitStartX).toBeCloseTo(chain.dirX * KNOCKBACK_DISTANCE * fraction, 5);
              expect(b.z - hitStartZ).toBeCloseTo(chain.dirZ * KNOCKBACK_DISTANCE * fraction, 5);
            }
          }

          // Only the zone being cleared takes it out (requirement 10.7).
          zoneCleared(b);
          expect(b.mode).toBe('inactive');
          hit(b, 0, 0);
          collapse(b);
          step(b, 1, 0, 0, out);
          expect(b.mode).toBe('inactive');
          expect(out.moveX).toBe(0);
          expect(out.moveZ).toBe(0);
        },
      ),
      { numRuns: 200 },
    );
  }, 30_000);

  // Feature: hollowmere-gameplay, Property 16: A correct answer collapses exactly the skeletons in range
  // **Validates: Requirements 7.5, 10.8, 22.5**
  it('collapses exactly the active skeletons within the radius and restarts bone piles in it', () => {
    const modes: SkeletonMode[] = ['inactive', 'walking', 'knockback', 'dazed', 'collapsing', 'bonePile', 'reassembling', 'recovering'];
    const arbBrain: fc.Arbitrary<SkeletonBrain> = fc.record({
      mode: fc.constantFrom(...modes),
      x: fc.double({ min: -25, max: 25, noNaN: true }),
      z: fc.double({ min: -25, max: 25, noNaN: true }),
      vx: fc.double({ min: -8, max: 8, noNaN: true }),
      vz: fc.double({ min: -8, max: 8, noNaN: true }),
      timer: fc.double({ min: 0.01, max: 5, noNaN: true }),
      dazeLeft: fc.double({ min: 0, max: 2, noNaN: true }),
      contactCooldown: fc.double({ min: 0, max: 1.5, noNaN: true }),
    });

    fc.assert(
      fc.property(
        fc.array(arbBrain, { maxLength: 12 }),
        fc.double({ min: -25, max: 25, noNaN: true }),
        fc.double({ min: -25, max: 25, noNaN: true }),
        fc.constantFrom(10, 8),
        (brains, px, pz, radius) => {
          const before = brains.map((b) => ({ ...b }));
          const count = collapseInRange(brains, px, pz, radius);

          let expectedCount = 0;
          brains.forEach((after, i) => {
            const was = before[i]!;
            const dx = was.x - px;
            const dz = was.z - pz;
            const inRange = dx * dx + dz * dz <= radius * radius;
            const active =
              was.mode === 'walking' || was.mode === 'knockback' || was.mode === 'dazed' || was.mode === 'recovering' || was.mode === 'reassembling';
            if (!inRange) {
              expect(after).toEqual(was);
            } else if (active) {
              expectedCount += 1;
              expect(after.mode).toBe('collapsing');
              expect(after.timer).toBe(COLLAPSE_SECONDS);
              expect(canDamage(after)).toBe(false);
              expect(isShootable(after)).toBe(false);
            } else if (was.mode === 'bonePile') {
              expect(after).toEqual({ ...was, timer: BONE_PILE_SECONDS });
            } else {
              // Collapsing and inactive skeletons are left alone.
              expect(after).toEqual(was);
            }
          });
          expect(count).toBe(expectedCount);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('skeleton brain examples', () => {
  const out: StepOut = { moveX: 0, moveZ: 0 };

  it('walks toward the player at half the player speed', () => {
    const b = createBrain();
    spawn(b, 0, 10);
    step(b, 1, 0, 0, out);
    expect(out.moveX).toBeCloseTo(0);
    expect(out.moveZ).toBeCloseTo(-2.1);
  });

  it('never reassembles earlier than 5 seconds after the last collapse of a bone pile', () => {
    const b = createBrain();
    spawn(b, 0, 10);
    collapse(b);
    step(b, COLLAPSE_SECONDS + 0.01, 0, 0, out);
    expect(b.mode).toBe('bonePile');
    step(b, 4, 0, 0, out);
    collapse(b);
    step(b, 4.9, 0, 0, out);
    expect(b.mode).toBe('bonePile');
    step(b, 0.2, 0, 0, out);
    expect(b.mode).toBe('reassembling');
  });
});
