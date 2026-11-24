import { describe, expect, it } from 'vitest';
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  type InstancedBufferAttribute,
  type MeshToonMaterial,
} from 'three';
import { lampEntries } from '../level/streetLamps';
import { isToonMaterial, patchToonShader, type ToonShader } from '../render/toonMaterials';
import { LAMP_BLEND_SECONDS, LAMP_LIT_ATTRIBUTE, StreetLamps } from './StreetLamps';

function makeModel(): { model: Group; geometry: BoxGeometry } {
  const geometry = new BoxGeometry(0.2, 3, 0.2);
  const model = new Group();
  model.add(new Mesh(geometry, new MeshStandardMaterial({ color: 0x4a5a6e })));
  return { model, geometry };
}

const positions = [
  [-3.5, 0.125, 11],
  [3.5, 0.125, 3],
  [-3.5, 0.125, -4],
] as const;

function makeLamps(): { lamps: StreetLamps; geometry: BoxGeometry } {
  const { model, geometry } = makeModel();
  return { lamps: new StreetLamps(model, lampEntries(positions)), geometry };
}

function litValues(lamps: StreetLamps): number[] {
  const mesh = lamps.object.children[0] as InstancedMesh;
  return [...(mesh.geometry.getAttribute(LAMP_LIT_ATTRIBUTE) as InstancedBufferAttribute).array];
}

describe('StreetLamps', () => {
  it('builds one instance per lamp, unlit, with the lamp material and its own copy of the geometry', () => {
    const { lamps, geometry } = makeLamps();
    expect(lamps.count).toBe(3);
    expect(lamps.object.children).toHaveLength(1);
    const mesh = lamps.object.children[0] as InstancedMesh;
    expect(mesh.count).toBe(3);
    expect(mesh.castShadow).toBe(true);
    // The attribute sits on a clone, so another zone's lamps (or the model itself) never share it.
    expect(geometry.getAttribute(LAMP_LIT_ATTRIBUTE)).toBeUndefined();
    expect(mesh.geometry).not.toBe(geometry);
    const material = mesh.material as MeshToonMaterial;
    expect(isToonMaterial(material)).toBe(true);
    expect(material.defines?.['HLK_LAMP']).toBe('');
    expect(litValues(lamps)).toEqual([0, 0, 0]);
    expect(lamps.litLevel).toBe(0);
    expect(lamps.isLit).toBe(false);
    expect(lamps.pools.map((p) => p.strength)).toEqual([0, 0, 0]);
  });

  it('places a pool under each lamp flame, a meter toward the center line', () => {
    const { lamps } = makeLamps();
    // The flame hangs 1 m along the arm; the arm of a lamp at x -3.5 points to +x.
    expect(lamps.pools[0]!.x).toBeCloseTo(-2.5, 6);
    expect(lamps.pools[1]!.x).toBeCloseTo(2.5, 6);
    expect(lamps.pools[0]!.z).toBeCloseTo(11, 6);
    for (const pool of lamps.pools) expect(pool.radius).toBeGreaterThan(1);
  });

  it('blends to lit over one second and stays lit', () => {
    const { lamps } = makeLamps();
    lamps.setLit(true);
    expect(lamps.isLit).toBe(true);
    expect(lamps.litLevel).toBe(0);
    expect(lamps.update(LAMP_BLEND_SECONDS / 4)).toBe(true);
    expect(lamps.litLevel).toBeCloseTo(0.25, 6);
    expect(litValues(lamps).every((v) => Math.abs(v - 0.25) < 1e-6)).toBe(true);
    expect(lamps.pools[0]!.strength).toBeCloseTo(0.25, 6);
    lamps.update(LAMP_BLEND_SECONDS);
    expect(lamps.litLevel).toBe(1);
    expect(litValues(lamps)).toEqual([1, 1, 1]);
    // Nothing more to do once lit: no change reported, and no way to dim by time alone.
    expect(lamps.update(5)).toBe(false);
    expect(lamps.litLevel).toBe(1);
  });

  it('ignores a zero or negative step and jumps at once with instant or snap', () => {
    const { lamps } = makeLamps();
    lamps.setLit(true);
    expect(lamps.update(0)).toBe(false);
    expect(lamps.update(-1)).toBe(false);
    lamps.snap();
    expect(lamps.litLevel).toBe(1);
    lamps.setLit(false, true);
    expect(lamps.litLevel).toBe(0);
    expect(litValues(lamps)).toEqual([0, 0, 0]);
    expect(lamps.pools.map((p) => p.strength)).toEqual([0, 0, 0]);
    lamps.setLit(true, true);
    expect(lamps.litLevel).toBe(1);
  });
});

describe('lamp shader', () => {
  it('adds the lit attribute and blends the glass glow only for lamp materials', () => {
    const shader: ToonShader = {
      vertexShader: '#include <fog_pars_vertex>\n#include <fog_vertex>',
      fragmentShader:
        '#include <lights_pars_begin>\n#include <fog_pars_fragment>\n#include <map_fragment>\n#include <emissivemap_fragment>\n' +
        '#include <lights_fragment_begin>\n#include <opaque_fragment>\n#include <fog_fragment>\n#include <dithering_fragment>\nvoid main() {',
      uniforms: {},
    };
    patchToonShader(shader);
    expect(shader.vertexShader).toContain('#ifdef HLK_LAMP\nattribute float hlkLit;');
    expect(shader.vertexShader).toContain('vHlkLit = hlkLit;');
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance += hlkGlow * vHlkLit;');
    // Without the define the compiled shader keeps the plain `totalEmissiveRadiance += hlkGlow;`.
    expect(shader.fragmentShader).toContain('#else\ntotalEmissiveRadiance += hlkGlow;\n#endif');
    expect(shader.uniforms['hlkLampOffColor']).toBeDefined();
  });
});
