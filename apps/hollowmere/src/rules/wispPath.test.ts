import { describe, expect, it } from 'vitest';
import { ZONES } from './zones';
import {
  BOB_AMPLITUDE,
  MAX_ANGULAR_SPEED,
  createWispPath,
  sampleWispPath,
  setupWispPath,
  wispPeakSpeed,
  type WispArea,
  type WispPath,
  type WispPoint,
} from './wispPath';

const AREA: WispArea = { x: 2, z: -6, halfWidth: 3, halfDepth: 1.5, y: 1.4 };
const EPS = 1e-9;

function pathFor(area: WispArea, seed: number, index: number, count: number, maxSpeed: number): WispPath {
  const path = createWispPath();
  setupWispPath(path, area, seed, index, count, maxSpeed);
  return path;
}

/** Largest speed between samples 1/240 s apart over 60 s, by finite differences. */
function sampledPeakSpeed(path: WispPath): number {
  const a: WispPoint = { x: 0, y: 0, z: 0 };
  const b: WispPoint = { x: 0, y: 0, z: 0 };
  const dt = 1 / 240;
  let peak = 0;
  sampleWispPath(path, 0, a);
  for (let t = dt; t <= 60; t += dt) {
    sampleWispPath(path, t, b);
    const speed = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / dt;
    if (speed > peak) peak = speed;
    a.x = b.x;
    a.y = b.y;
    a.z = b.z;
  }
  return peak;
}

describe('setupWispPath', () => {
  it('is deterministic for the same seed, index, count and cap', () => {
    expect(pathFor(AREA, 42, 1, 4, 1.2)).toEqual(pathFor(AREA, 42, 1, 4, 1.2));
  });

  it('gives different phases for different seeds and for different wisps of one seed', () => {
    const a = pathFor(AREA, 42, 0, 4, 1.2);
    expect(pathFor(AREA, 43, 0, 4, 1.2).phaseX).not.toBe(a.phaseX);
    expect(pathFor(AREA, 42, 1, 4, 1.2).phaseX).not.toBe(a.phaseX);
  });

  it('caps the speed bound at the zone wisp speed in every zone', () => {
    for (const zone of ZONES) {
      for (let count = 1; count <= 5; count++) {
        for (let i = 0; i < count; i++) {
          const path = pathFor(AREA, 7 + i, i, count, zone.wispMaxSpeed);
          expect(wispPeakSpeed(path)).toBeLessThanOrEqual(zone.wispMaxSpeed + EPS);
        }
      }
    }
  });

  it('keeps the sampled speed at or under 0.5 m/s in Zone 1 (requirement 13.3)', () => {
    const cap = ZONES[0].wispMaxSpeed;
    expect(cap).toBe(0.5);
    for (let i = 0; i < 4; i++) {
      expect(sampledPeakSpeed(pathFor(AREA, 1234, i, 4, cap))).toBeLessThanOrEqual(cap + EPS);
    }
  });

  it('limits the x frequency so a wisp in a tiny area does not jitter', () => {
    const tiny: WispArea = { x: 0, z: 0, halfWidth: 0.05, halfDepth: 0.05, y: 1 };
    expect(pathFor(tiny, 3, 0, 1, ZONES[1].wispMaxSpeed).freqX).toBeLessThanOrEqual(MAX_ANGULAR_SPEED);
  });

  it('keeps the wisp still with a cap of 0', () => {
    const path = pathFor(AREA, 9, 0, 1, 0);
    expect(wispPeakSpeed(path)).toBe(0);
    const a: WispPoint = { x: 0, y: 0, z: 0 };
    const b: WispPoint = { x: 0, y: 0, z: 0 };
    sampleWispPath(path, 0, a);
    sampleWispPath(path, 30, b);
    expect(b).toEqual(a);
  });

  it('clamps the index into the lanes and treats a count below 1 as 1', () => {
    expect(pathFor(AREA, 5, 9, 3, 1.2).centerX).toBeCloseTo(pathFor(AREA, 5, 2, 3, 1.2).centerX, 12);
    expect(pathFor(AREA, 5, -1, 3, 1.2).centerX).toBeCloseTo(pathFor(AREA, 5, 0, 3, 1.2).centerX, 12);
    expect(pathFor(AREA, 5, 0, 0, 1.2).centerX).toBeCloseTo(AREA.x, 12);
  });
});

describe('sampleWispPath', () => {
  it('stays inside its own lane of the wisp area and bobs around the area height', () => {
    const out: WispPoint = { x: 0, y: 0, z: 0 };
    for (let count = 1; count <= 5; count++) {
      const laneWidth = (2 * AREA.halfWidth) / count;
      for (let i = 0; i < count; i++) {
        const path = pathFor(AREA, 99, i, count, ZONES[1].wispMaxSpeed);
        const laneMin = AREA.x - AREA.halfWidth + laneWidth * i;
        for (let t = 0; t <= 120; t += 0.25) {
          sampleWispPath(path, t, out);
          expect(out.x).toBeGreaterThanOrEqual(laneMin - EPS);
          expect(out.x).toBeLessThanOrEqual(laneMin + laneWidth + EPS);
          expect(Math.abs(out.z - AREA.z)).toBeLessThanOrEqual(AREA.halfDepth + EPS);
          expect(Math.abs(out.y - AREA.y)).toBeLessThanOrEqual(BOB_AMPLITUDE + EPS);
        }
      }
    }
  });

  it('writes into the given point and moves over time', () => {
    const path = pathFor(AREA, 11, 0, 3, ZONES[1].wispMaxSpeed);
    const out: WispPoint = { x: 0, y: 0, z: 0 };
    sampleWispPath(path, 0, out);
    const x0 = out.x;
    const z0 = out.z;
    sampleWispPath(path, 1, out);
    expect(Math.hypot(out.x - x0, out.z - z0)).toBeGreaterThan(0);
  });
});
