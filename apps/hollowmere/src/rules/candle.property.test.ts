import { MAX_WAX } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CONTACT_WAX,
  CandleEffect,
  DIM_SECONDS,
  RELIGHT_GRACE_SECONDS,
  RELIGHT_WAX,
  SEED_WAX,
  createCandle,
  damage,
  onCardDismissed,
  step,
  type Candle,
} from './candle';
import { ZONES } from './zones';

type Op =
  | { readonly kind: 'contact' }
  | { readonly kind: 'seed' }
  | { readonly kind: 'wrong' }
  | { readonly kind: 'dismiss' }
  | { readonly kind: 'tick'; readonly real: number; readonly sim: number };

// Time steps are multiples of 1/16, so sums are exact in floating point.
const arbStep = fc.integer({ min: 0, max: 40 }).map((n) => n / 16);

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 2, arbitrary: fc.constant<Op>({ kind: 'contact' }) },
  { weight: 2, arbitrary: fc.constant<Op>({ kind: 'seed' }) },
  { weight: 2, arbitrary: fc.constant<Op>({ kind: 'wrong' }) },
  { weight: 2, arbitrary: fc.constant<Op>({ kind: 'dismiss' }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('tick' as const), real: arbStep, sim: arbStep }) },
);

function expectedAfter(before: number, amount: number): number {
  return Math.min(MAX_WAX, Math.max(0, before - amount));
}

describe('candle properties', () => {
  // Feature: hollowmere-gameplay, Property 13: The candle stays in range and always relights
  // **Validates: Requirements 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.9, 16.8, 22.6, 27.3**
  it('stays in range, takes the right wax, and every candle out gets exactly one dim and one relight', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3 }), fc.boolean(), fc.array(arbOp, { maxLength: 120 }), (zoneIndex, relaxed, ops) => {
        const zone = ZONES[zoneIndex]!;
        // The caller decides what reaches the candle: zone 1 has no skeletons and no wax loss, relaxed sends none.
        const contactWax = relaxed || zone.skeletonCap === 0 ? 0 : CONTACT_WAX;
        const seedWax = relaxed || zoneIndex !== 3 ? 0 : SEED_WAX;
        const wrongWax = relaxed ? 0 : zone.wrongAnswerWax;

        const c: Candle = createCandle();
        let cardShown = false;
        let outs = 0; // times wax reached 0
        let dims = 0; // StartDim effects
        let dimRealSeconds = 0;

        const apply = (amount: number, source: 'contact' | 'seed' | 'wrong'): void => {
          const before = c.wax;
          const phaseBefore = c.phase;
          const grace = c.graceLeft > 0;
          const effect = damage(c, amount, source, cardShown);
          const takes = phaseBefore === 'lit' && amount > 0 && (source === 'wrong' || !grace);
          expect(c.wax).toBe(takes ? expectedAfter(before, amount) : before);
          if (takes && c.wax === 0) outs++;
          if (effect === CandleEffect.StartDim) {
            expect(cardShown).toBe(false);
            dims++;
            dimRealSeconds = 0;
          }
        };

        for (const op of ops) {
          if (op.kind === 'contact') apply(contactWax, 'contact');
          else if (op.kind === 'seed') apply(seedWax, 'seed');
          else if (op.kind === 'wrong') {
            cardShown = true; // the card shows at once on a wrong answer
            apply(wrongWax, 'wrong');
          } else if (op.kind === 'dismiss') {
            cardShown = false;
            if (onCardDismissed(c) === CandleEffect.StartDim) {
              dims++;
              dimRealSeconds = 0;
            }
          } else {
            const wasDimming = c.phase === 'dimming';
            const effect = step(c, op.real, op.sim);
            if (wasDimming) dimRealSeconds += op.real;
            if (effect === CandleEffect.Relit) {
              expect(wasDimming).toBe(true);
              expect(dimRealSeconds).toBeGreaterThanOrEqual(DIM_SECONDS);
              expect(dimRealSeconds - op.real).toBeLessThan(DIM_SECONDS);
              expect(c.wax).toBe(RELIGHT_WAX);
              expect(c.graceLeft).toBe(RELIGHT_GRACE_SECONDS);
              expect(c.phase).toBe('lit');
            } else if (wasDimming) {
              expect(c.phase).toBe('dimming');
              expect(c.wax).toBe(0);
            }
          }

          // Invariants after every operation.
          expect(c.wax).toBeGreaterThanOrEqual(0);
          expect(c.wax).toBeLessThanOrEqual(MAX_WAX);
          if (zoneIndex === 0 || relaxed) expect(c.wax).toBe(MAX_WAX);
          expect(dims).toBeLessThanOrEqual(outs);
          expect(outs - dims).toBe(c.phase === 'outWaiting' ? 1 : 0);
          if (c.phase !== 'lit') expect(c.wax).toBe(0);
          if (c.phase === 'outWaiting') expect(cardShown).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('candle unit', () => {
  it('relights exactly one second of real time after a candle out, with a 3 second grace that ignores contact', () => {
    const c = createCandle();
    expect(damage(c, 100, 'contact', false)).toBe(CandleEffect.StartDim);
    expect(step(c, 0.5, 0.5)).toBe(CandleEffect.None);
    expect(step(c, 0.5, 0)).toBe(CandleEffect.Relit);
    expect(c.wax).toBe(RELIGHT_WAX);
    expect(damage(c, CONTACT_WAX, 'contact', false)).toBe(CandleEffect.None);
    expect(c.wax).toBe(RELIGHT_WAX);
    expect(damage(c, 5, 'wrong', false)).toBe(CandleEffect.None);
    expect(c.wax).toBe(RELIGHT_WAX - 5);
    step(c, 0, RELIGHT_GRACE_SECONDS);
    expect(damage(c, CONTACT_WAX, 'contact', false)).toBe(CandleEffect.None);
    expect(c.wax).toBe(RELIGHT_WAX - 5 - CONTACT_WAX);
  });

  it('waits for the card before dimming', () => {
    const c = createCandle();
    c.wax = 5;
    expect(damage(c, 5, 'wrong', true)).toBe(CandleEffect.None);
    expect(c.phase).toBe('outWaiting');
    expect(step(c, 5, 5)).toBe(CandleEffect.None);
    expect(c.wax).toBe(0);
    expect(onCardDismissed(c)).toBe(CandleEffect.StartDim);
    expect(onCardDismissed(c)).toBe(CandleEffect.None);
    expect(step(c, DIM_SECONDS, 0)).toBe(CandleEffect.Relit);
  });
});
