import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  MAX_PITCH,
  MAX_STEP,
  PLAYER_RADIUS,
  clampAxis,
  clampPitch,
  dampFactor,
  moveAxes,
  stepCount,
  wishDirection,
} from './playerMath';

const out = { x: 0, z: 0 };

describe('clampAxis', () => {
  it('keeps a body of the given radius inside the range', () => {
    expect(clampAxis(-10, -4.5, 4.5, PLAYER_RADIUS)).toBeCloseTo(-4.15);
    expect(clampAxis(10, -4.5, 4.5, PLAYER_RADIUS)).toBeCloseTo(4.15);
    expect(clampAxis(1.25, -4.5, 4.5, PLAYER_RADIUS)).toBe(1.25);
  });

  it('centers the body when the gap is narrower than it', () => {
    expect(clampAxis(3, -0.2, 0.2, PLAYER_RADIUS)).toBe(0);
  });

  it('always lands inside the range, for any value', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), (value) => {
        const result = clampAxis(value, -4.5, 4.5, PLAYER_RADIUS);
        expect(result).toBeGreaterThanOrEqual(-4.5 + PLAYER_RADIUS);
        expect(result).toBeLessThanOrEqual(4.5 - PLAYER_RADIUS);
      }),
    );
  });
});

describe('clampPitch', () => {
  it('stops a little short of straight up and down', () => {
    expect(clampPitch(10)).toBe(MAX_PITCH);
    expect(clampPitch(-10)).toBe(-MAX_PITCH);
    expect(clampPitch(0.3)).toBe(0.3);
  });
});

describe('wishDirection', () => {
  it('walks down -Z at yaw 0, and strafes right along +X', () => {
    const forward = wishDirection(0, 1, 0, { x: 0, z: 0 });
    expect(forward.x).toBeCloseTo(0);
    expect(forward.z).toBeCloseTo(-1);
    const right = wishDirection(0, 0, 1, { x: 0, z: 0 });
    expect(right.x).toBeCloseTo(1);
    expect(right.z).toBeCloseTo(0);
  });

  it('follows the view when it turns left (positive yaw turns toward -X)', () => {
    const forward = wishDirection(Math.PI / 2, 1, 0, { x: 0, z: 0 });
    expect(forward.x).toBeCloseTo(-1);
    expect(forward.z).toBeCloseTo(0);
  });

  it('is never longer than 1, so walking diagonally is not faster', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -20, max: 20, noNaN: true }),
        fc.constantFrom(-1, 0, 1),
        fc.constantFrom(-1, 0, 1),
        (yaw, forward, strafe) => {
          const dir = wishDirection(yaw, forward, strafe, out);
          expect(Math.hypot(dir.x, dir.z)).toBeLessThanOrEqual(1 + 1e-9);
          if (forward === 0 && strafe === 0) expect(Math.hypot(dir.x, dir.z)).toBe(0);
        },
      ),
    );
  });
});

describe('moveAxes', () => {
  it('maps WASD to forward and strafe, and opposite keys cancel', () => {
    expect({ ...moveAxes(new Set(['KeyW']), out) }).toEqual({ x: 1, z: 0 });
    expect({ ...moveAxes(new Set(['KeyS', 'KeyA']), out) }).toEqual({ x: -1, z: -1 });
    expect({ ...moveAxes(new Set(['KeyW', 'KeyS', 'KeyD']), out) }).toEqual({ x: 0, z: 1 });
    expect({ ...moveAxes(new Set(['KeyQ']), out) }).toEqual({ x: 0, z: 0 });
  });
});

describe('stepCount and dampFactor', () => {
  it('cuts a move into steps no longer than MAX_STEP', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 5, noNaN: true }), (distance) => {
        const steps = stepCount(distance);
        expect(steps).toBeGreaterThanOrEqual(1);
        expect(distance / steps).toBeLessThanOrEqual(MAX_STEP + 1e-9);
      }),
    );
  });

  it('stays between 0 and 1 and grows with the frame time', () => {
    expect(dampFactor(14, 0)).toBe(0);
    expect(dampFactor(14, 1 / 60)).toBeGreaterThan(0);
    expect(dampFactor(14, 1 / 30)).toBeGreaterThan(dampFactor(14, 1 / 60));
    expect(dampFactor(14, 10)).toBeLessThanOrEqual(1);
  });
});
