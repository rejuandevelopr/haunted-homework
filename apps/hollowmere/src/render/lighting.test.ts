import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { DEFAULT_KEY_LIGHT_SHADOW, aimKeyLight, createKeyLight, shadowTexelSize, validateKeyLightShadow } from './lighting';

describe('createKeyLight', () => {
  it('casts one 2048 shadow map with acne bias settings', () => {
    const light = createKeyLight();
    expect(light.castShadow).toBe(true);
    expect(light.shadow.mapSize.toArray()).toEqual([2048, 2048]);
    expect(light.shadow.bias).toBe(DEFAULT_KEY_LIGHT_SHADOW.bias);
    expect(light.shadow.normalBias).toBe(DEFAULT_KEY_LIGHT_SHADOW.normalBias);
    expect(light.shadow.camera.right - light.shadow.camera.left).toBe(DEFAULT_KEY_LIGHT_SHADOW.halfExtent * 2);
    expect(light.shadow.camera.far).toBe(DEFAULT_KEY_LIGHT_SHADOW.far);
  });

  it('pushes depth back a little and lookups out along the normal by 1 to 4 texels', () => {
    const { bias, normalBias } = DEFAULT_KEY_LIGHT_SHADOW;
    expect(bias).toBeLessThan(0);
    expect(bias).toBeGreaterThan(-0.005);
    const texels = normalBias / shadowTexelSize();
    expect(texels).toBeGreaterThanOrEqual(1);
    expect(texels).toBeLessThanOrEqual(4);
  });

  it('rejects settings that bring acne back or detach shadows', () => {
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, normalBias: 0 })).toThrow(/normal bias/);
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, normalBias: 0.5 })).toThrow(/normal bias/);
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, bias: 0.001 })).toThrow(/bias/);
    expect(() => validateKeyLightShadow({ ...DEFAULT_KEY_LIGHT_SHADOW, distance: 55 })).toThrow(/near and far/);
  });
});

describe('aimKeyLight', () => {
  it('places the light along the direction from its target', () => {
    const light = createKeyLight();
    light.target.position.set(1, 0, -2);
    aimKeyLight(light, new Vector3(0, 1, 0), 10);
    expect(light.position.toArray()).toEqual([1, 10, -2]);
  });
});
