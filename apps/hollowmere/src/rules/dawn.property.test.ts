import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FINAL_BLEND_SECONDS,
  STEP_BLEND_SECONDS,
  TIME_OF_DAY_STEP,
  createDawn,
  isBlending,
  lampsLitFor,
  onQuotaAnswer,
  onZoneComplete,
  resetDawn,
  startDawnAt,
  step,
  type Dawn,
} from './dawn';
import { TOTAL_QUOTA, ZONES } from './zones';

/** Quota answers at which each zone completes: 2, 5, 7, 10. */
const BOUNDARIES: readonly number[] = ZONES.map((_, i) => ZONES.slice(0, i + 1).reduce((sum, z) => sum + z.quota, 0));

type Op =
  | { readonly kind: 'quota' }
  | { readonly kind: 'extraCorrect' }
  | { readonly kind: 'wrong' }
  | { readonly kind: 'candleOut' }
  | { readonly kind: 'tick'; readonly dt: number }
  | { readonly kind: 'restart' };

// Multiples of 1/16 add up exactly in floating point.
const arbDt = fc.integer({ min: 0, max: 64 }).map((n) => n / 16);
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 5, arbitrary: fc.constant<Op>({ kind: 'quota' }) },
  { weight: 1, arbitrary: fc.constant<Op>({ kind: 'extraCorrect' }) },
  { weight: 2, arbitrary: fc.constant<Op>({ kind: 'wrong' }) },
  { weight: 1, arbitrary: fc.constant<Op>({ kind: 'candleOut' }) },
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('tick' as const), dt: arbDt }) },
  { weight: 1, arbitrary: fc.constant<Op>({ kind: 'restart' }) },
);

/** What the value settles to: a copy of the struct stepped far past every blend. */
function settled(d: Dawn): number {
  const copy: Dawn = { ...d };
  step(copy, FINAL_BLEND_SECONDS + 1);
  return copy.value;
}

function lampMaskAfter(quota: number): number {
  let mask = 0;
  BOUNDARIES.forEach((b, i) => {
    if (quota >= b) mask |= 1 << i;
  });
  return mask;
}

describe('dawn properties', () => {
  // Feature: hollowmere-gameplay, Property 14: Time of day follows quota answers only
  // **Validates: Requirements 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7, 26.8, 26.11, 26.13, 26.14**
  it('time of day follows the quota answers only, and the lit lamps are those of the completed zones', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 80 }), (ops) => {
        const d = createDawn();
        let quota = 0;
        expect(d.value).toBe(0);
        expect(d.lampsLit).toBe(0);
        for (const op of ops) {
          const before = { ...d };
          switch (op.kind) {
            case 'quota': {
              // Only an answer in quota reaches the dawn; the level has TOTAL_QUOTA of them.
              if (quota >= TOTAL_QUOTA) break;
              quota += 1;
              onQuotaAnswer(d, quota);
              const zone = BOUNDARIES.indexOf(quota);
              if (zone >= 0) onZoneComplete(d, zone);
              // The last step takes 3 seconds, every other step 1 second.
              expect(d.duration).toBe(quota === TOTAL_QUOTA ? FINAL_BLEND_SECONDS : STEP_BLEND_SECONDS);
              expect(d.to).toBe(TIME_OF_DAY_STEP * quota);
              break;
            }
            case 'tick':
              step(d, op.dt);
              break;
            case 'restart':
              resetDawn(d);
              quota = 0;
              expect(d.value).toBe(0);
              expect(d.lampsLit).toBe(0);
              break;
            default:
              // Extra correct answers, wrong answers and candle outs call nothing: the struct stays as it is.
              expect(d).toEqual(before);
          }
          expect(d.value).toBeGreaterThanOrEqual(0);
          expect(d.value).toBeLessThanOrEqual(1);
          // Never decreases, except on a restart.
          if (op.kind !== 'restart') expect(d.value).toBeGreaterThanOrEqual(before.value);
          // After the blends settle, the value is 0.1 times the quota answers since the last restart.
          expect(settled(d)).toBe(TIME_OF_DAY_STEP * quota);
          // The lit lamps are exactly those of the completed zones, and a lit lamp stays lit.
          expect(d.lampsLit).toBe(lampMaskAfter(quota));
          if (op.kind !== 'restart') expect(d.lampsLit & before.lampsLit).toBe(before.lampsLit);
          for (let i = 0; i < ZONES.length; i++) expect(lampsLitFor(d, i)).toBe(quota >= BOUNDARIES[i]!);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 14: Time of day follows quota answers only
  // **Validates: Requirements 26.5, 26.6, 26.7**
  it('each zone starts at its start value and the last blend ends on 1 after exactly its duration', () => {
    fc.assert(
      fc.property(fc.array(arbDt, { minLength: 10, maxLength: 10 }), (waits) => {
        const d = createDawn();
        for (let answer = 1; answer <= TOTAL_QUOTA; answer++) {
          onQuotaAnswer(d, answer);
          const duration = answer === TOTAL_QUOTA ? FINAL_BLEND_SECONDS : STEP_BLEND_SECONDS;
          // Just short of the duration the blend is still running; at the duration it is over.
          const from = d.value;
          step(d, duration * 0.99);
          expect(isBlending(d)).toBe(true);
          expect(d.value).toBeGreaterThanOrEqual(from);
          expect(d.value).toBeLessThan(TIME_OF_DAY_STEP * answer);
          // Any further time past the end leaves the blend over (the step clamps at the duration).
          step(d, duration + waits[answer - 1]!);
          expect(isBlending(d)).toBe(false);
          expect(d.value).toBe(TIME_OF_DAY_STEP * answer);
          const zone = BOUNDARIES.indexOf(answer);
          // 0.1 * 7 is 0.7000000000000001 in floating point, so the zone start values compare to 12 digits.
          if (zone >= 0 && zone < ZONES.length - 1) expect(d.value).toBeCloseTo(ZONES[zone + 1]!.startTimeOfDay, 12);
        }
        expect(d.value).toBe(1);
      }),
      { numRuns: 100 },
    );
  });
});

describe('dawn unit', () => {
  it('starts at night with every lamp unlit', () => {
    const d = createDawn();
    expect(d).toMatchObject({ value: 0, to: 0, lampsLit: 0 });
    expect(isBlending(d)).toBe(false);
  });

  it('eases a step over one second: slow at the ends, half way at the middle', () => {
    const d = createDawn();
    onQuotaAnswer(d, 1);
    step(d, 0.25);
    expect(d.value).toBeLessThan(TIME_OF_DAY_STEP * 0.25);
    step(d, 0.25);
    expect(d.value).toBeCloseTo(TIME_OF_DAY_STEP / 2, 10);
    step(d, 0.5);
    expect(d.value).toBe(TIME_OF_DAY_STEP);
  });

  it('takes 3 seconds from 0.9 to 1 for the last step, even from the middle of the step before', () => {
    const d = createDawn();
    for (let i = 1; i <= 9; i++) {
      onQuotaAnswer(d, i);
      step(d, 2);
    }
    expect(d.value).toBe(TIME_OF_DAY_STEP * 9);
    onQuotaAnswer(d, 10);
    step(d, 2);
    expect(d.value).toBeLessThan(1);
    step(d, 1);
    expect(d.value).toBe(1);
  });

  it('retargets from where it is when a step arrives mid blend, never going back', () => {
    const d = createDawn();
    onQuotaAnswer(d, 1);
    step(d, 0.5);
    const middle = d.value;
    onQuotaAnswer(d, 2);
    expect(d.from).toBe(middle);
    step(d, 0.01);
    expect(d.value).toBeGreaterThanOrEqual(middle);
    step(d, 2);
    expect(d.value).toBe(TIME_OF_DAY_STEP * 2);
  });

  it('ignores a zero or repeated total, and clamps past 10', () => {
    const d = createDawn();
    onQuotaAnswer(d, 0);
    expect(isBlending(d)).toBe(false);
    onQuotaAnswer(d, 3);
    step(d, 5);
    const before = { ...d };
    onQuotaAnswer(d, 3);
    expect(d).toEqual(before);
    onQuotaAnswer(d, 14);
    step(d, 5);
    expect(d.value).toBe(1);
  });

  it('a restart puts the night and the unlit lamps back, mid blend too', () => {
    const d = createDawn();
    onQuotaAnswer(d, 2);
    onZoneComplete(d, 0);
    step(d, 0.4);
    resetDawn(d);
    expect(d).toEqual(createDawn());
  });

  it('a run that starts in a later zone stands at its start value with the earlier lamps lit', () => {
    const d = createDawn();
    startDawnAt(d, 5, 2);
    expect(d.value).toBeCloseTo(ZONES[2].startTimeOfDay, 12);
    expect(isBlending(d)).toBe(false);
    expect([0, 1, 2, 3].map((i) => lampsLitFor(d, i))).toEqual([true, true, false, false]);
  });

  it('ignores a zone index outside the level', () => {
    const d = createDawn();
    onZoneComplete(d, -1);
    onZoneComplete(d, 1.5);
    onZoneComplete(d, 99);
    expect(d.lampsLit).toBe(0);
  });
});
