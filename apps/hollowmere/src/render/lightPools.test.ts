import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Box3, MeshStandardMaterial, Vector3 } from 'three';
import { CRYPT_CEILING_Y } from '../level/crypt.layout';
import { DOORSTEP_STEPS, facadeDetails } from '../level/facadeDetails';
import { parseLayout } from '../level/layout';
import { glowPools, lightAnchors } from '../level/SceneBuilder';
import { STREET, STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from '../level/street.layout';
import {
  DEFAULT_LIGHT_POOLS,
  LIGHT_POOL_MAX_HEIGHT,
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

  it('adds a smaller, softer glow pool round every doorstep jack o lantern, after the lantern pools', () => {
    const entries = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
    const anchors = lightAnchors(entries);
    const glows = glowPools(entries);
    expect(glows.length).toBeGreaterThan(8);
    expect(setLightPools(anchors, 0, DEFAULT_LIGHT_POOLS, glows)).toBe(anchors.length + glows.length);
    expect(anchors.length + glows.length).toBeLessThanOrEqual(MAX_LIGHT_POOLS);
    for (const glow of glows) {
      expect(glow.radius).toBeLessThan(poolRadius(2.45));
      expect(glow.strength).toBeLessThan(1);
    }
    // Every street door's step gets warm light from the jack o lantern beside it.
    const steps = facadeDetails(entries).filter((d) => d.kind === 'doorstep');
    const top = new Vector3();
    for (const step of steps.filter((_, i) => i % DOORSTEP_STEPS.length === 0)) {
      const box = new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5)).applyMatrix4(step.matrix);
      box.getCenter(top);
      const lit = Math.max(poolLightAt(box.min.x, box.min.z), poolLightAt(box.min.x, box.max.z), poolLightAt(box.max.x, box.min.z), poolLightAt(box.max.x, box.max.z));
      expect(lit, `step at ${top.x.toFixed(1)}, ${top.z.toFixed(1)}`).toBeGreaterThan(0);
    }
  });

  it('scales each pool by its strength share', () => {
    setLightPools([], 0, DEFAULT_LIGHT_POOLS, [{ x: 1, z: 1, radius: 1, strength: 0.5 }]);
    expect(poolLightAt(1, 1)).toBeCloseTo(DEFAULT_LIGHT_POOLS.innerStrength * 0.5, 6);
    expect(poolLightAt(2.1, 1)).toBe(0);
  });

  it('keeps every pool radius within its limits and drops pools past the shader limit', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: 0, max: 6, noNaN: true })), { maxLength: 40 }), (points) => {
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

  it('gives no pool above the ground: the Crypt roof underside stays unlit', () => {
    expect(LIGHT_POOL_PARS_GLSL).toContain(`step( ${LIGHT_POOL_MAX_HEIGHT.toFixed(1)}, vHlkWorldY )`);
    // Street stones, curbs and doorsteps lie under 1 m, the roof is above 6 m.
    expect(LIGHT_POOL_MAX_HEIGHT).toBeGreaterThan(1);
    expect(CRYPT_CEILING_Y).toBeGreaterThan(LIGHT_POOL_MAX_HEIGHT);
  });
});
