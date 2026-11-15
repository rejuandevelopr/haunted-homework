import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MeshStandardMaterial, Vector3 } from 'three';
import { parseLayout } from '../level/layout';
import { lightAnchors } from '../level/SceneBuilder';
import { STREET, STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from '../level/street.layout';
import {
  DEFAULT_LIGHT_POOLS,
  LIGHT_POOL_PARS_GLSL,
  LIGHT_POOL_UNIFORMS,
  MAX_LIGHT_POOLS,
  poolLightAt,
  poolRadius,
  setLightPools,
} from './lightPools';
import { getToonMaterial, patchToonShader } from './toonMaterials';

afterEach(() => {
  setLightPools([]);
});

describe('light pools', () => {
  it('puts a two band pool under each lantern: bright core, softer ring, dark outside', () => {
    setLightPools([new Vector3(2, 2.45, -3)]);
    const r = poolRadius(2.45);
    expect(r).toBeCloseTo(2.45 * DEFAULT_LIGHT_POOLS.radiusPerHeight, 6);
    expect(poolLightAt(2, -3)).toBeCloseTo(DEFAULT_LIGHT_POOLS.innerStrength, 6);
    expect(poolLightAt(2 + r * 0.75, -3)).toBeCloseTo(DEFAULT_LIGHT_POOLS.outerStrength, 6);
    expect(poolLightAt(2 + r + 0.01, -3)).toBe(0);
  });

  it('lights the street stones under every lantern of the street, not just the 4 with point lights', () => {
    const anchors = lightAnchors(parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS));
    expect(setLightPools(anchors)).toBe(anchors.length);
    expect(anchors.length).toBeGreaterThan(4);
    for (const anchor of anchors) {
      // On the cobbles nearest the lantern.
      const x = Math.max(-STREET.curb + 0.3, Math.min(STREET.curb - 0.3, anchor.x));
      expect(poolLightAt(x, anchor.z), `lantern at z ${anchor.z}`).toBeGreaterThanOrEqual(DEFAULT_LIGHT_POOLS.outerStrength);
    }
  });

  it('keeps every pool radius within its limits and drops pools past the shader limit', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: 0, max: 6, noNaN: true })), { maxLength: 24 }), (points) => {
        const count = setLightPools(points.map(([x, y]) => new Vector3(x, y, -x)));
        expect(count).toBe(Math.min(points.length, MAX_LIGHT_POOLS));
        expect(LIGHT_POOL_UNIFORMS.hlkPoolCount.value).toBe(count);
        LIGHT_POOL_UNIFORMS.hlkPools.value.forEach((pool, i) => {
          if (i >= count) expect(pool.w).toBe(0);
          else {
            expect(pool.w).toBeGreaterThanOrEqual(DEFAULT_LIGHT_POOLS.minRadius);
            expect(pool.w).toBeLessThanOrEqual(DEFAULT_LIGHT_POOLS.maxRadius);
          }
        });
      }),
    );
  });

  it('only ground materials get the pools, which replace the point lights there', () => {
    const source = new MeshStandardMaterial({ color: 0x4a5a6e });
    const ground = getToonMaterial(source, null, { lightPools: true });
    const wall = getToonMaterial(source);
    expect(ground).not.toBe(wall);
    expect(ground.defines?.['HLK_LIGHT_POOLS']).toBe('');
    expect(wall.defines?.['HLK_LIGHT_POOLS']).toBeUndefined();

    const shader = {
      vertexShader: '#include <fog_pars_vertex>\n#include <fog_vertex>',
      fragmentShader: 'void main() {\n#include <opaque_fragment>',
      uniforms: {} as Record<string, { value: unknown }>,
    };
    patchToonShader(shader);
    expect(shader.fragmentShader).toContain(LIGHT_POOL_PARS_GLSL);
    expect(shader.fragmentShader).toContain('hlkLightPool( diffuseColor.rgb )');
    expect(shader.vertexShader).toContain('vHlkWorldXZ = hlkWorld.xz;');
    expect(shader.uniforms['hlkPools']).toBe(LIGHT_POOL_UNIFORMS.hlkPools);
  });
});
