import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SHOT_INTERVAL_SECONDS, createBlaster, step, tryFire } from './blaster';

type Op = { readonly kind: 'fire' } | { readonly kind: 'tick'; readonly realDt: number };

// Multiples of 1/64 keep every subtraction from 0.3 exact in floating point.
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<Op>({ kind: 'fire' }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('tick' as const), realDt: fc.integer({ min: 0, max: 32 }).map((n) => n / 64) }) },
);

describe('blaster properties', () => {
  // Feature: hollowmere-gameplay, Property 21: The blaster fires at most every 0.3 seconds and never runs dry
  // **Validates: Requirements 5.4**
  it('accepts a shot exactly when 0.3 s have passed since the last accepted shot', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 150 }), (ops) => {
        const b = createBlaster();
        let sinceLast = Number.POSITIVE_INFINITY; // real seconds since the last accepted shot
        let lastGap = Number.POSITIVE_INFINITY;
        for (const op of ops) {
          if (op.kind === 'tick') {
            step(b, op.realDt);
            sinceLast += op.realDt;
          } else {
            const ready = sinceLast >= SHOT_INTERVAL_SECONDS;
            const accepted = tryFire(b);
            expect(accepted).toBe(ready);
            if (accepted) {
              lastGap = sinceLast;
              sinceLast = 0;
              expect(lastGap).toBeGreaterThanOrEqual(SHOT_INTERVAL_SECONDS);
            }
          }
          expect(b.cooldown).toBeGreaterThanOrEqual(0);
          expect(b.cooldown).toBeLessThanOrEqual(SHOT_INTERVAL_SECONDS);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('blaster unit', () => {
  it('fires at once, refuses inside 0.3 s, and has no ammo', () => {
    const b = createBlaster();
    expect(tryFire(b)).toBe(true);
    expect(tryFire(b)).toBe(false);
    step(b, 0.25);
    expect(tryFire(b)).toBe(false);
    step(b, 0.05);
    expect(tryFire(b)).toBe(true);
    for (let i = 0; i < 1000; i++) {
      step(b, 0.3);
      expect(tryFire(b)).toBe(true);
    }
  });
});
