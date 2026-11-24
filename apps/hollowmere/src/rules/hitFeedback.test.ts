import { describe, expect, it } from 'vitest';
import {
  createHitFeedback,
  FeedbackStep,
  flashing,
  HIT_FLASH_SECONDS,
  HIT_MARKER_SECONDS,
  markHit,
  reset,
  startFlash,
  startWaxFlash,
  step,
  WAX_FLASH_SECONDS,
} from './hitFeedback';

describe('hit feedback timers (requirements 24.1, 24.8)', () => {
  it('uses the specified durations: flash 0.1 s, marker 0.15 s', () => {
    expect(HIT_FLASH_SECONDS).toBe(0.1);
    expect(HIT_MARKER_SECONDS).toBe(0.15);
  });

  it('starts with everything off', () => {
    const f = createHitFeedback();
    expect(flashing(f)).toBe(false);
    expect(f.markerLeft).toBe(0);
    expect(f.waxLeft).toBe(0);
    expect(step(f, 0.5)).toBe(FeedbackStep.None);
  });

  it('flashes the target for 0.1 s and reports the end once', () => {
    const f = createHitFeedback();
    startFlash(f, 1, 3);
    expect(flashing(f)).toBe(true);
    expect([f.flashKind, f.flashRef]).toEqual([1, 3]);
    expect(step(f, 0.06)).toBe(FeedbackStep.None);
    expect(flashing(f)).toBe(true);
    expect(step(f, 0.05)).toBe(FeedbackStep.FlashEnded);
    expect(flashing(f)).toBe(false);
    expect(step(f, 0.05)).toBe(FeedbackStep.None);
  });

  it('keeps the hit marker for 0.15 s, longer than the flash, and restarts it on a new hit', () => {
    const f = createHitFeedback();
    markHit(f);
    startFlash(f, 2, 0);
    step(f, 0.1);
    expect(flashing(f)).toBe(false);
    expect(f.markerLeft).toBeGreaterThan(0);
    step(f, 0.04);
    expect(f.markerLeft).toBeGreaterThan(0);
    step(f, 0.02);
    expect(f.markerLeft).toBe(0);
    markHit(f);
    step(f, 0.1);
    markHit(f);
    expect(f.markerLeft).toBe(HIT_MARKER_SECONDS);
  });

  it('flashes the candle bar for its own time and ends it', () => {
    const f = createHitFeedback();
    startWaxFlash(f);
    expect(f.waxLeft).toBe(WAX_FLASH_SECONDS);
    step(f, WAX_FLASH_SECONDS / 2);
    expect(f.waxLeft).toBeGreaterThan(0);
    step(f, WAX_FLASH_SECONDS);
    expect(f.waxLeft).toBe(0);
  });

  it('a new flash replaces a running one', () => {
    const f = createHitFeedback();
    startFlash(f, 1, 0);
    step(f, 0.05);
    startFlash(f, 3, 2);
    expect([f.flashKind, f.flashRef, f.flashLeft]).toEqual([3, 2, HIT_FLASH_SECONDS]);
  });

  it('ignores a zero, negative or NaN step and clears everything on reset', () => {
    const f = createHitFeedback();
    markHit(f);
    startFlash(f, 1, 0);
    startWaxFlash(f);
    step(f, 0);
    step(f, -1);
    step(f, Number.NaN);
    expect(f.flashLeft).toBe(HIT_FLASH_SECONDS);
    reset(f);
    expect([f.flashLeft, f.markerLeft, f.waxLeft]).toEqual([0, 0, 0]);
  });
});
