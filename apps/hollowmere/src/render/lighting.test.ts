import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Box3, Vector3 } from 'three';
import { DEFAULT_KEY_LIGHT_SHADOW, aimKeyLight, createKeyLight, shadowTexelSize, validateKeyLightShadow } from './lighting';
import { skyDirection } from './skySettings';

const area = new Box3(new Vector3(-10, 0, -10), new Vector3(10, 3, 10));

/** Every corner of the box, in shadow camera space, fits inside the fitted frustum. */
function frustumHoldsArea(box: Box3, light: ReturnType<typeof createKeyLight>): boolean {
  const camera = light.shadow.camera;
  const corner = new Vector3();
  for (let i = 0; i < 8; i += 1) {
    corner
      .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
      .applyMatrix4(camera.matrixWorldInverse);
    const eps = 1e-6;
    if (corner.x < camera.left - eps || corner.x > camera.right + eps) return false;
    if (corner.y < camera.bottom - eps || corner.y > camera.top + eps) return false;
    if (-corner.z < camera.near - eps || -corner.z > camera.far + eps) return false;
  }
  return true;
}

describe('createKeyLight', () => {
  it('casts one 4096 shadow map with a small PCF radius', () => {
    const light = createKeyLight();
    expect(light.castShadow).toBe(true);
    expect(light.shadow.mapSize.toArray()).toEqual([4096, 4096]);
    expect(light.shadow.radius).toBe(DEFAULT_KEY_LIGHT_SHADOW.radius);
  });

  it('rejects settings that bring acne back or detach shadows', () => {
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, normalBiasTexels: 0.5 })).toThrow(/normal bias/);
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, normalBiasTexels: 6 })).toThrow(/normal bias/);
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, depthBiasMeters: 0.2 })).toThrow(/depth bias/);
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, mapSize: 0 })).toThrow(/map size/);
  });
});

describe('aimKeyLight', () => {
  it('aims at the center of the play area from the light direction', () => {
    const light = createKeyLight();
    const toward = skyDirection(26, 18);
    aimKeyLight(light, toward, area);
    expect(light.target.position.toArray()).toEqual([0, 1.5, 0]);
    const offset = light.position.clone().sub(light.target.position).normalize();
    expect(offset.angleTo(toward)).toBeCloseTo(0);
  });

  it('fits the frustum tighter than the old fixed 24 m box with a 2048 map', () => {
    const light = createKeyLight();
    aimKeyLight(light, skyDirection(26, 18), area);
    const camera = light.shadow.camera;
    // Old setup: 24 m / 2048 = 1.17 cm texels over a 59.5 m depth range.
    expect(shadowTexelSize(light)).toBeLessThan(0.01);
    expect(camera.far - camera.near).toBeLessThan(30);
  });

  it('derives the biases from the fitted frustum', () => {
    const light = createKeyLight();
    aimKeyLight(light, skyDirection(26, 18), area);
    const camera = light.shadow.camera;
    expect(light.shadow.normalBias).toBeCloseTo(DEFAULT_KEY_LIGHT_SHADOW.normalBiasTexels * shadowTexelSize(light));
    expect(light.shadow.bias).toBeLessThan(0);
    expect(-light.shadow.bias * (camera.far - camera.near)).toBeCloseTo(DEFAULT_KEY_LIGHT_SHADOW.depthBiasMeters);
  });

  /** **Validates: Requirements 3** (moon shadows cover the whole play area at any light angle) */
  it('property: the fitted frustum holds the whole play area for any light above the horizon', () => {
    const light = createKeyLight();
    fc.assert(
      fc.property(
        fc.double({ min: 5, max: 85, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        (elevation, azimuth) => {
          aimKeyLight(light, skyDirection(elevation, azimuth), area);
          expect(light.shadow.camera.near).toBeGreaterThan(0);
          expect(frustumHoldsArea(area, light)).toBe(true);
          const texels = light.shadow.normalBias / shadowTexelSize(light);
          expect(texels).toBeCloseTo(DEFAULT_KEY_LIGHT_SHADOW.normalBiasTexels);
        },
      ),
    );
  });
});
