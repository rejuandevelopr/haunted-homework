import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BOSS_PHASES,
  SEED_COUNT,
  SEED_SPEED,
  SEED_SPREAD,
  WIND_UP_SECONDS,
  bossSegmentsLeft,
  cancelVolley,
  crackStageOf,
  createVolley,
  inBellTower,
  isWindingUp,
  phaseOf,
  seedTurn,
  startVolley,
  step,
  windUpLean,
} from './boss';
import { applyAnswer, enterNextZone, startRun, startRunAt } from './progress';
import { ZONES } from './zones';

describe('boss phases', () => {
  it('has one phase per Bell Tower quota answer (requirement 16.2)', () => {
    expect(BOSS_PHASES).toBe(ZONES[3].quota);
  });

  it('is in phase 1 before the Bell Tower and never counts as the Bell Tower there', () => {
    for (let i = 0; i < 3; i++) {
      const p = startRunAt(i);
      expect(inBellTower(p)).toBe(false);
      expect(phaseOf(p)).toBe(1);
      expect(crackStageOf(p)).toBe(0);
      expect(bossSegmentsLeft(p)).toBeNull();
    }
  });

  it('walks phase 1, 2, 3, defeated with the cracks and bar segments, and a wrong answer changes nothing', () => {
    let p = startRunAt(3);
    expect(inBellTower(p)).toBe(true);
    const seen: unknown[] = [];
    for (let i = 0; i < BOSS_PHASES; i++) {
      seen.push([phaseOf(p), crackStageOf(p), bossSegmentsLeft(p)]);
      expect(applyAnswer(p, false).progress).toBe(p);
      p = applyAnswer(p, true).progress;
    }
    seen.push([phaseOf(p), crackStageOf(p), bossSegmentsLeft(p)]);
    expect(seen).toEqual([
      [1, 0, 3],
      [2, 1, 2],
      [3, 2, 1],
      ['defeated', 3, 0],
    ]);
    expect(p.levelComplete).toBe(true);
  });

  it('the third boss answer completes the level, and the Crypt does not', () => {
    let p = startRun();
    let outcome = 'none';
    for (let z = 0; z < 4; z++) {
      for (let i = 0; i < ZONES[z]!.quota; i++) {
        const step = applyAnswer(p, true);
        p = step.progress;
        outcome = step.outcome;
        if (z === 2 && i === ZONES[2].quota - 1) expect(outcome).toBe('zoneComplete');
      }
      if (z < 3) p = enterNextZone(p);
    }
    expect(outcome).toBe('levelComplete');
  });
});

describe('seed volley constants (requirement 16.6)', () => {
  it('throws at least 3 seeds, at most 3 m/s, after a 0.5 s wind up', () => {
    expect(SEED_COUNT).toBeGreaterThanOrEqual(3);
    expect(SEED_SPEED).toBeLessThanOrEqual(3);
    expect(WIND_UP_SECONDS).toBe(0.5);
  });
});

describe('seed volley timing', () => {
  it('an idle volley releases nothing', () => {
    const v = createVolley();
    expect(isWindingUp(v)).toBe(false);
    expect(step(v, 10)).toBe(0);
  });

  it('releases nothing during the wind up and all seeds on the frame it ends', () => {
    const v = createVolley();
    startVolley(v);
    expect(isWindingUp(v)).toBe(true);
    // Binary fractions add up exactly in floating point.
    expect(step(v, 0.25)).toBe(0);
    expect(step(v, 0.125)).toBe(0);
    expect(step(v, 0.125)).toBe(SEED_COUNT);
    expect(isWindingUp(v)).toBe(false);
    expect(step(v, 1)).toBe(0);
  });

  it('a long frame still throws exactly one volley', () => {
    const v = createVolley();
    startVolley(v);
    expect(step(v, 5)).toBe(SEED_COUNT);
    expect(step(v, 5)).toBe(0);
  });

  it('ignores zero, negative and NaN time', () => {
    const v = createVolley();
    startVolley(v);
    expect(step(v, 0)).toBe(0);
    expect(step(v, -1)).toBe(0);
    expect(step(v, Number.NaN)).toBe(0);
    expect(v.windUp).toBe(WIND_UP_SECONDS);
  });

  it('does not stack a second volley while one winds up, and can start again after the throw', () => {
    const v = createVolley();
    startVolley(v);
    step(v, 0.3);
    startVolley(v);
    expect(v.windUp).toBeCloseTo(0.2, 9);
    expect(step(v, 0.2)).toBe(SEED_COUNT);
    startVolley(v);
    expect(step(v, WIND_UP_SECONDS)).toBe(SEED_COUNT);
  });

  it('a cancelled volley throws nothing', () => {
    const v = createVolley();
    startVolley(v);
    cancelVolley(v);
    expect(step(v, 1)).toBe(0);
  });

  it('the lean rises from 0 to 1 over the wind up and is 0 when idle', () => {
    const v = createVolley();
    expect(windUpLean(v)).toBe(0);
    startVolley(v);
    expect(windUpLean(v)).toBe(0);
    step(v, WIND_UP_SECONDS / 2);
    expect(windUpLean(v)).toBeCloseTo(0.5, 9);
    step(v, WIND_UP_SECONDS);
    expect(windUpLean(v)).toBe(0);
  });

  it('any split of the time throws exactly SEED_COUNT seeds, and never before 0.5 s', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 40 }).map((n) => n / 64), { minLength: 1, maxLength: 60 }), (dts) => {
        const v = createVolley();
        startVolley(v);
        let elapsed = 0;
        let released = 0;
        for (const dt of dts) {
          elapsed += dt;
          const n = step(v, dt);
          if (n > 0) expect(elapsed).toBeGreaterThanOrEqual(WIND_UP_SECONDS);
          released += n;
        }
        expect(released).toBe(elapsed >= WIND_UP_SECONDS ? SEED_COUNT : 0);
      }),
      { numRuns: 100 },
    );
  });
});

describe('seedTurn', () => {
  it('fans three seeds SEED_SPREAD apart round the middle one', () => {
    expect(seedTurn(0, 3)).toBeCloseTo(-SEED_SPREAD, 9);
    expect(seedTurn(1, 3)).toBe(0);
    expect(seedTurn(2, 3)).toBeCloseTo(SEED_SPREAD, 9);
  });

  it('a single seed flies straight', () => {
    expect(seedTurn(0, 1)).toBe(0);
  });
});
