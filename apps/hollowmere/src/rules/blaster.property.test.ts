import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { QUEUE_CAPACITY, SHOT_INTERVAL_SECONDS, clearQueue, createBlaster, queueDigit, step, takeQueuedDigit, tryFire } from './blaster';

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

describe('blaster digit queue', () => {
  it('hands out queued digits oldest first and says 0 when none waits', () => {
    const b = createBlaster();
    expect(takeQueuedDigit(b)).toBe(0);
    expect(queueDigit(b, 3)).toBe(true);
    expect(queueDigit(b, 1)).toBe(true);
    expect(queueDigit(b, 7)).toBe(true);
    expect([takeQueuedDigit(b), takeQueuedDigit(b), takeQueuedDigit(b), takeQueuedDigit(b)]).toEqual([3, 1, 7, 0]);
  });

  it('drops a press when the queue is full, and refuses anything that is not a digit', () => {
    const b = createBlaster();
    for (let i = 1; i <= QUEUE_CAPACITY; i++) expect(queueDigit(b, i)).toBe(true);
    expect(queueDigit(b, 8)).toBe(false);
    expect(queueDigit(b, 0)).toBe(false);
    expect(queueDigit(b, 1.5)).toBe(false);
    expect(b.queuedCount).toBe(QUEUE_CAPACITY);
    expect(takeQueuedDigit(b)).toBe(1);
    // A freed slot takes a new press again.
    expect(queueDigit(b, 8)).toBe(true);
  });

  it('empties on clear and is empty on a new blaster', () => {
    const b = createBlaster();
    expect(b.queuedCount).toBe(0);
    queueDigit(b, 2);
    clearQueue(b);
    expect(takeQueuedDigit(b)).toBe(0);
  });

  // **Validates: Requirements 5.4, 5.7** A queued press is never lost and never fires early.
  it('keeps queued digits in order through any sequence of presses and takes', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.integer({ min: 1, max: 8 }), fc.constant(0)), { maxLength: 60 }), (ops) => {
        const b = createBlaster();
        const model: number[] = [];
        for (const op of ops) {
          if (op === 0) {
            expect(takeQueuedDigit(b)).toBe(model.shift() ?? 0);
          } else {
            const accepted = queueDigit(b, op);
            expect(accepted).toBe(model.length < QUEUE_CAPACITY);
            if (accepted) model.push(op);
          }
          expect(b.queuedCount).toBe(model.length);
        }
      }),
      { numRuns: 200 },
    );
  });
});
