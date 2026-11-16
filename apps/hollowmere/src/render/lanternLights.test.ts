import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Vector3 } from 'three';
import {
  DEFAULT_LANTERN_LIGHTS,
  DEFAULT_WALL_POOLS,
  LanternLights,
  WALL_POOL_UNIFORMS,
  handoverFade,
  lanternFalloff,
  nearestAnchors,
  setWallPools,
  wallPoolAt,
} from './lanternLights';
import { paletteColor } from './palette';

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

/** **Validates: Requirements 2, 3** (walls stay cool blue; warm light reads as pools round each lantern) */
describe('wall pools', () => {
  const { innerDistance, outerDistance, innerStrength, outerStrength } = DEFAULT_WALL_POOLS;
  // The wall lantern's point light sits about 1.85 m in front of the wall.
  const wallGap = 1.85;
  const onWall = (aside: number): number => Math.hypot(wallGap, aside);

  it('matches three.js distance falloff', () => {
    expect(lanternFalloff(2, 0, 2)).toBeCloseTo(0.25);
    expect(lanternFalloff(6.5, 6.5, 2)).toBe(0);
    expect(lanternFalloff(3, 6.5, 2)).toBeCloseTo((1 / 9) * (1 - (3 / 6.5) ** 4) ** 2);
  });

  it('lights a wall in two hard bands round the lantern and leaves the rest cool', () => {
    setWallPools();
    expect(wallPoolAt(onWall(0))).toBe(innerStrength);
    expect(wallPoolAt(onWall(1.2))).toBe(innerStrength);
    expect(wallPoolAt(onWall(2))).toBe(outerStrength);
    // Past about 2.4 m along the wall the old smooth falloff still tinted the plaster tan; now nothing.
    expect(wallPoolAt(onWall(2.6))).toBe(0);
    expect(wallPoolAt(onWall(4))).toBe(0);
    expect(wallPoolAt(innerDistance - 0.01)).toBe(innerStrength);
    expect(wallPoolAt(outerDistance + 0.01)).toBe(0);
  });

  it('caps the light right next to a lantern, so props never burn out', () => {
    expect(wallPoolAt(0.3)).toBe(innerStrength);
    // A face turned from the lantern drops a toon band.
    expect(wallPoolAt(onWall(0), 64 / 255)).toBeLessThan(innerStrength);
  });

  it('dims a handed over pool instead of shrinking it', () => {
    expect(wallPoolAt(onWall(1.2), 1, 0.5)).toBeCloseTo(innerStrength * 0.5);
    expect(wallPoolAt(onWall(2), 1, 0)).toBe(0);
  });

  it('writes pumpkin pool uniforms that follow the lantern lights', () => {
    new LanternLights([new Vector3()]);
    const u = WALL_POOL_UNIFORMS;
    expect(u.hlkWallPoolColor.value.equals(paletteColor('pumpkin'))).toBe(true);
    expect(u.hlkWallPoolLevels.value.x).toBeGreaterThan(u.hlkWallPoolLevels.value.y);
    expect(u.hlkWallPoolStrength.value.x).toBe(innerStrength);
    expect(u.hlkLanternFull.value).toBeCloseTo(DEFAULT_LANTERN_LIGHTS.intensity * paletteColor('pumpkin').r);
    expect(() => setWallPools(DEFAULT_LANTERN_LIGHTS, { ...DEFAULT_WALL_POOLS, outerDistance: 7 })).toThrow();
  });
});
