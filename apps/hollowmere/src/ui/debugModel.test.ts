import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DRAW_CALL_BUDGET,
  FpsMeter,
  formatDrawCalls,
  formatFps,
  isOverBudget,
  screenshotFilename,
} from './debugModel';

describe('FpsMeter', () => {
  it('reads 0 before any frame', () => {
    expect(new FpsMeter().fps).toBe(0);
  });

  it('averages steady frames', () => {
    const meter = new FpsMeter(10);
    for (let i = 0; i < 25; i += 1) meter.push(1 / 60);
    expect(meter.fps).toBeCloseTo(60, 6);
  });

  it('weighs a slow frame by its time and drops frames older than the window', () => {
    const meter = new FpsMeter(4);
    meter.push(0.1);
    meter.push(0.1);
    meter.push(0.1);
    meter.push(0.1);
    expect(meter.fps).toBeCloseTo(10, 6);
    for (let i = 0; i < 4; i += 1) meter.push(0.01);
    expect(meter.fps).toBeCloseTo(100, 6);
  });

  it('ignores zero, negative and non finite frame times', () => {
    const meter = new FpsMeter(4);
    meter.push(0.02);
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) meter.push(bad);
    expect(meter.fps).toBeCloseTo(50, 6);
  });

  it('reset clears the history', () => {
    const meter = new FpsMeter(4);
    meter.push(0.02);
    meter.reset();
    expect(meter.fps).toBe(0);
  });

  it('equals the window size over the sum of the last frames, for any frame times', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.array(fc.double({ min: 0.001, max: 1, noNaN: true }), { minLength: 1, maxLength: 80 }),
        (size, deltas) => {
          const meter = new FpsMeter(size);
          for (const d of deltas) meter.push(d);
          const last = deltas.slice(-size);
          const expected = last.length / last.reduce((a, b) => a + b, 0);
          expect(meter.fps).toBeCloseTo(expected, 6);
        },
      ),
    );
  });
});

describe('overlay text', () => {
  it('rounds fps and draw calls', () => {
    expect(formatFps(59.6)).toBe('60 fps');
    expect(formatFps(Number.NaN)).toBe('0 fps');
    expect(formatDrawCalls(212.4)).toBe('212 draw calls');
    expect(formatDrawCalls(-3)).toBe('0 draw calls');
  });

  it('flags 300 draw calls or more as over budget', () => {
    expect(DRAW_CALL_BUDGET).toBe(300);
    expect(isOverBudget(299)).toBe(false);
    expect(isOverBudget(300)).toBe(true);
  });
});

describe('screenshotFilename', () => {
  it('formats a local time with zero padding', () => {
    expect(screenshotFilename(new Date(2026, 10, 5, 9, 4, 3))).toBe('haunted-homework-20261105-090403.png');
  });

  it('always makes a safe png name', () => {
    fc.assert(
      fc.property(fc.date({ min: new Date(2000, 0, 1), max: new Date(2099, 11, 31), noInvalidDate: true }), (date) => {
        expect(screenshotFilename(date)).toMatch(/^haunted-homework-\d{8}-\d{6}\.png$/);
      }),
    );
  });
});
