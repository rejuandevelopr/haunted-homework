import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Vector3 } from 'three';
import { DEFAULT_LANTERN_LIGHTS, LanternLights, handoverFade, nearestAnchors } from './lanternLights';

const street = [-20, -10, 0, 10, 20, 30].map((z, i) => new Vector3(i % 2 ? -2.4 : 2.4, 2.6, z));

describe('nearestAnchors', () => {
  it('returns the nearest lanterns in order and the first one left out', () => {
    const index = new Int32Array(3);
    const distance = new Float32Array(3);
    const leftOut = nearestAnchors(street, new Vector3(0, 1.6, 1), 3, index, distance);
    expect(Array.from(index)).toEqual([2, 3, 1]);
    expect(leftOut).toBeCloseTo(street[4]!.distanceTo(new Vector3(0, 1.6, 1)));
  });

  it('property: matches a full sort for any viewer position', () => {
    fc.assert(
      fc.property(fc.double({ min: -40, max: 40, noNaN: true }), fc.double({ min: -5, max: 5, noNaN: true }), (z, x) => {
        const viewer = new Vector3(x, 1.6, z);
        const index = new Int32Array(4);
        const distance = new Float32Array(4);
        const leftOut = nearestAnchors(street, viewer, 4, index, distance);
        const sorted = street.map((a) => a.distanceTo(viewer)).sort((a, b) => a - b);
        expect(Array.from(distance)).toEqual(sorted.slice(0, 4).map(Math.fround));
        expect(leftOut).toBeCloseTo(sorted[4]!);
      }),
    );
  });
});

describe('LanternLights', () => {
  it('uses a fixed pool of 3 to 4 point lights, never one per lantern', () => {
    const pool = new LanternLights(street);
    expect(pool.lights.length).toBe(DEFAULT_LANTERN_LIGHTS.count);
    expect(pool.lights.length).toBeGreaterThanOrEqual(3);
    expect(pool.lights.length).toBeLessThanOrEqual(4);
    expect(pool.lights.every((light) => !light.castShadow)).toBe(true);
  });

  it('puts full strength lights on the nearest lanterns', () => {
    const pool = new LanternLights(street);
    pool.update(new Vector3(0, 1.6, 0));
    expect(pool.lights[0]!.position.equals(street[2]!)).toBe(true);
    expect(pool.lights[0]!.intensity).toBe(DEFAULT_LANTERN_LIGHTS.intensity);
  });

  it('hands a light over at zero strength, so lights never pop', () => {
    // The 4th nearest and the first left out are equally far: the 4th must be dark.
    expect(handoverFade(10, 10, 5)).toBe(0);
    expect(handoverFade(2, 10, 5)).toBe(1);
    expect(handoverFade(7.5, 10, 5)).toBeCloseTo(0.5);
    expect(handoverFade(3, Infinity, 5)).toBe(1);
  });

  it('handles fewer lanterns than pool lights', () => {
    const pool = new LanternLights(street.slice(0, 2));
    pool.update(new Vector3());
    expect(pool.lights.filter((light) => light.intensity > 0)).toHaveLength(2);
  });
});
