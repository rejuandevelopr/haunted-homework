import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BANNER_SECONDS,
  FADE_IN_SECONDS,
  FADE_OUT_SECONDS,
  MAX_TRANSITION_SECONDS,
  TransitionStep,
  begin,
  createZoneTransition,
  isRunning,
  reset,
  step,
} from './zoneTransition';

/** Runs frames of `dt` until the timeline is idle. Returns the total time and every flag seen. */
function runToEnd(dt: number, ready: (time: number) => boolean) {
  const t = createZoneTransition();
  begin(t);
  let time = 0;
  let swaps = 0;
  let dones = 0;
  let swapAt = -1;
  const phases: string[] = [t.phase];
  for (let i = 0; i < 100000 && isRunning(t); i++) {
    time += dt;
    const flags = step(t, dt, ready(time));
    if (flags & TransitionStep.Swap) {
      swaps += 1;
      swapAt = time;
    }
    if (flags & TransitionStep.Done) dones += 1;
    if (flags & TransitionStep.PhaseChanged) phases.push(t.phase);
  }
  return { time, swaps, dones, swapAt, phases, t };
}

describe('zone transition timing', () => {
  it('the fades take 1 s together and the whole timeline stays under 2 s (requirement 12.5)', () => {
    expect(FADE_OUT_SECONDS + FADE_IN_SECONDS).toBeLessThan(MAX_TRANSITION_SECONDS);
    expect(BANNER_SECONDS + FADE_OUT_SECONDS + FADE_IN_SECONDS).toBeLessThanOrEqual(MAX_TRANSITION_SECONDS);
  });

  it('is idle until begun, and idle steps do nothing', () => {
    const t = createZoneTransition();
    expect(isRunning(t)).toBe(false);
    expect(step(t, 1, true)).toBe(TransitionStep.None);
    begin(t);
    expect(t.phase).toBe('banner');
    expect(isRunning(t)).toBe(true);
    reset(t);
    expect(t.phase).toBe('idle');
  });

  it('goes banner, fadeOut, fadeIn, idle with one swap while black and one done, in 1.8 s when the zone is ready', () => {
    const run = runToEnd(0.05, () => true);
    expect(run.phases).toEqual(['banner', 'fadeOut', 'fadeIn', 'idle']);
    expect(run.swaps).toBe(1);
    expect(run.dones).toBe(1);
    // The swap happens when the fade out is over.
    // Within one frame (0.05 s): summing frame times in floating point can push a boundary to the next frame.
    expect(Math.abs(run.swapAt - (BANNER_SECONDS + FADE_OUT_SECONDS))).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(Math.abs(run.time - (BANNER_SECONDS + FADE_OUT_SECONDS + FADE_IN_SECONDS))).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(run.time).toBeLessThanOrEqual(MAX_TRANSITION_SECONDS);
  });

  it('holds on black while the next zone is not ready, then swaps and fades in once it is', () => {
    const readyAt = 5;
    const run = runToEnd(0.1, (time) => time >= readyAt);
    expect(run.phases).toEqual(['banner', 'fadeOut', 'hold', 'fadeIn', 'idle']);
    expect(run.swaps).toBe(1);
    expect(run.dones).toBe(1);
    expect(run.swapAt).toBeGreaterThanOrEqual(readyAt - 1e-9);
    // The fade in starts when the zone is ready: it takes 0.5 s, plus at most one 0.1 s frame.
    expect(run.time - run.swapAt).toBeGreaterThanOrEqual(FADE_IN_SECONDS - 1e-9);
    expect(run.time - run.swapAt).toBeLessThanOrEqual(FADE_IN_SECONDS + 0.1 + 1e-9);
  });

  it('never swaps while the next zone is not ready', () => {
    const t = createZoneTransition();
    begin(t);
    let flags = 0;
    for (let i = 0; i < 200; i++) flags |= step(t, 0.1, false);
    expect(flags & TransitionStep.Swap).toBe(0);
    expect(flags & TransitionStep.Done).toBe(0);
    expect(t.phase).toBe('hold');
  });

  it('one long frame crosses every boundary and still swaps once, then is done', () => {
    const t = createZoneTransition();
    begin(t);
    const flags = step(t, 10, true);
    expect(flags & TransitionStep.Swap).toBeTruthy();
    expect(flags & TransitionStep.Done).toBeTruthy();
    expect(t.phase).toBe('idle');
  });

  it('ignores negative and zero time', () => {
    const t = createZoneTransition();
    begin(t);
    expect(step(t, -1, true)).toBe(TransitionStep.None);
    expect(step(t, 0, true)).toBe(TransitionStep.None);
    expect(t.phase).toBe('banner');
    expect(t.left).toBe(BANNER_SECONDS);
  });
});

describe('zone transition properties', () => {
  it('for any frame sizes and any readiness, swap and done each happen at most once, swap before done, and ready timelines end within the limit', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 0.1, noNaN: true }), { minLength: 1, maxLength: 200 }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        (dts, readyAfter) => {
          const t = createZoneTransition();
          begin(t);
          let time = 0;
          let swaps = 0;
          let dones = 0;
          let swapped = false;
          for (const dt of dts) {
            time += dt;
            const flags = step(t, dt, time >= readyAfter);
            if (flags & TransitionStep.Swap) {
              swaps += 1;
              swapped = true;
              // The swap needs a ready zone, and the screen is black at that moment.
              expect(time).toBeGreaterThanOrEqual(readyAfter);
              expect(time + 1e-9).toBeGreaterThanOrEqual(BANNER_SECONDS + FADE_OUT_SECONDS);
            }
            if (flags & TransitionStep.Done) {
              dones += 1;
              expect(swapped).toBe(true);
            }
          }
          expect(swaps).toBeLessThanOrEqual(1);
          expect(dones).toBeLessThanOrEqual(1);
          if (readyAfter === 0) {
            // A zone that is ready at once: the timeline needs no more than the banner and both fades, plus one frame.
            const total = dts.reduce((a, b) => a + b, 0);
            if (total >= MAX_TRANSITION_SECONDS + 0.1) expect(dones).toBe(1);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
