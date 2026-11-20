import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DISMISS_LOCK_SECONDS, canDismiss, createCardLock, show, step, tryDismiss } from './explanationLock';
import { EXPLANATION_SCALE, simScale } from './timeScale';
import type { ScreenName } from './screenFlow';

type Op =
  | { readonly kind: 'show' }
  | { readonly kind: 'tick'; readonly realDt: number; readonly screen: ScreenName }
  | { readonly kind: 'dismiss' };

// Multiples of 1/16 add up exactly in floating point.
const arbDt = fc.integer({ min: 0, max: 48 }).map((n) => n / 16);
const arbScreen = fc.constantFrom<ScreenName>('playing', 'explanation', 'paused', 'zoneTransition', 'victory');

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 1, arbitrary: fc.constant<Op>({ kind: 'show' }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('tick' as const), realDt: arbDt, screen: arbScreen }) },
  { weight: 3, arbitrary: fc.constant<Op>({ kind: 'dismiss' }) },
);

describe('explanation lock properties', () => {
  // Feature: hollowmere-gameplay, Property 19: The explanation card cannot be dismissed early
  // **Validates: Requirements 8.5, 8.6, 8.9**
  it('a dismiss succeeds exactly when the card is shown and 1.5 real seconds have passed', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 100 }), fc.boolean(), (ops, relaxed) => {
        const lock = createCardLock();
        let shown = false;
        let realSinceShow = 0;
        for (const op of ops) {
          if (op.kind === 'show') {
            show(lock);
            shown = true;
            realSinceShow = 0;
          } else if (op.kind === 'tick') {
            // The sim scale changes the sim delta, but the lock only ever gets the real delta.
            const simDt = op.realDt * simScale(op.screen, { relaxed, midnight: false });
            expect(simDt).toBeLessThanOrEqual(op.realDt);
            step(lock, op.realDt);
            if (shown) realSinceShow += op.realDt;
          } else {
            const allowed = shown && realSinceShow >= DISMISS_LOCK_SECONDS;
            const before = { shown: lock.shown, elapsed: lock.elapsed };
            expect(tryDismiss(lock)).toBe(allowed);
            if (allowed) {
              shown = false;
              expect(lock.shown).toBe(false);
            } else {
              expect({ shown: lock.shown, elapsed: lock.elapsed }).toEqual(before);
            }
          }
          expect(lock.shown).toBe(shown);
          expect(canDismiss(lock)).toBe(shown && realSinceShow >= DISMISS_LOCK_SECONDS);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('explanation lock unit', () => {
  it('ignores a dismiss at 1.4 seconds and accepts it at 1.5', () => {
    const lock = createCardLock();
    expect(tryDismiss(lock)).toBe(false);
    show(lock);
    step(lock, 1.25);
    step(lock, 0.125);
    expect(canDismiss(lock)).toBe(false);
    expect(tryDismiss(lock)).toBe(false);
    step(lock, 0.125);
    expect(canDismiss(lock)).toBe(true);
    expect(tryDismiss(lock)).toBe(true);
    expect(tryDismiss(lock)).toBe(false);
  });

  it('does not count time while no card is shown', () => {
    const lock = createCardLock();
    step(lock, 10);
    show(lock);
    expect(lock.elapsed).toBe(0);
    expect(canDismiss(lock)).toBe(false);
  });
});

describe('simScale', () => {
  const normal = { relaxed: false, midnight: false };

  it('follows the design table', () => {
    expect(simScale('playing', normal)).toBe(1);
    expect(simScale('explanation', normal)).toBe(EXPLANATION_SCALE);
    expect(EXPLANATION_SCALE).toBe(0.2);
    expect(simScale('explanation', { relaxed: true, midnight: false })).toBe(1);
    expect(simScale('explanation', { relaxed: false, midnight: true })).toBe(1);
    expect(simScale('victory', normal)).toBe(1);
    for (const s of ['paused', 'confirmRestart', 'settings', 'zoneTransition'] as const) expect(simScale(s, normal)).toBe(0);
    for (const s of ['title', 'results', 'loading', 'error'] as const) expect(simScale(s, normal)).toBe(0);
  });
});
