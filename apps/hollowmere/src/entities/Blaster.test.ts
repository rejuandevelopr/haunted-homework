import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  BackSide,
  DirectionalLight,
  HemisphereLight,
  MeshBasicMaterial,
  MeshToonMaterial,
  PerspectiveCamera,
  Vector3,
  type BufferAttribute,
} from 'three';
import { paletteColor, PALETTE_TOKENS } from '../render/palette';
import { isToonMaterial, patchToonShader, VIEWMODEL_MASK_GLSL, type ToonShader } from '../render/toonMaterials';
import {
  Blaster,
  CHAMBER_FLASH,
  RECOIL_KICK_SECONDS,
  RECOIL_SECONDS,
  VIEWMODEL_POSE,
  recoilAmount,
} from './Blaster';
import { CHAMBER_GLOW, MUZZLE_POSITION, buildBlasterModel, createBlasterMaterials } from './models/blasterModel';

describe('buildBlasterModel', () => {
  const materials = createBlasterMaterials();
  const model = buildBlasterModel(materials);
  const body = model.chambers[0]!;

  it('is one toon mesh plus one hull mesh: two draw calls', () => {
    const meshes: unknown[] = [];
    model.root.traverse((object) => {
      if ((object as { isMesh?: boolean }).isMesh) meshes.push(object);
    });
    expect(meshes).toEqual([body, model.hull]);
    expect(model.chambers).toHaveLength(1);
  });

  it('uses the shared toon setup as a viewmodel material with vertex colors and a white tint', () => {
    const material = body.material as MeshToonMaterial;
    expect(isToonMaterial(material)).toBe(true);
    expect(material.gradientMap).not.toBeNull();
    expect(material.vertexColors).toBe(true);
    expect(material.color.getHex()).toBe(0xffffff); // palette-guard-ignore: identity tint, the vertices carry the color
    expect(material.defines?.['HLK_VIEWMODEL']).toBe('');
    expect(material.emissive.equals(paletteColor('pumpkin'))).toBe(true);
    expect(material.emissiveIntensity).toBe(CHAMBER_GLOW);
    expect(material.emissiveMap).not.toBeNull();
  });

  it('paints every vertex with a palette token, and only glass vertices read the glow texel', () => {
    const colors = body.geometry.getAttribute('color') as BufferAttribute;
    const uvs = body.geometry.getAttribute('uv') as BufferAttribute;
    const tokens = new Set(PALETTE_TOKENS.map((token) => paletteColor(token).getHex()));
    const pumpkin = paletteColor('pumpkin');
    let glowing = 0;
    for (let i = 0; i < colors.count; i += 1) {
      const hex = paletteColor('ink').setRGB(colors.getX(i), colors.getY(i), colors.getZ(i)).getHex();
      expect(tokens.has(hex)).toBe(true);
      if (uvs.getX(i) > 0.5) {
        glowing += 1;
        expect(hex).toBe(pumpkin.getHex());
      }
    }
    expect(glowing).toBeGreaterThan(0);
    expect(glowing).toBeLessThan(colors.count);
  });

  it('has an ink inverted hull with smooth normals and the viewmodel mask', () => {
    const hull = model.hull.material as MeshBasicMaterial;
    expect(hull.side).toBe(BackSide);
    expect(hull.color.equals(paletteColor('ink'))).toBe(true);
    expect(model.hull.geometry.getAttribute('normal')).toBeDefined();
    expect(model.hull.geometry.getAttribute('position').count).toBeLessThan(body.geometry.getAttribute('position').count);
    const shader = { vertexShader: 'void main() {\n#include <begin_vertex>\n}', fragmentShader: '#include <dithering_fragment>', uniforms: {} as Record<string, { value: unknown }> };
    hull.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('transformed += normalize( normal ) * hlkHullWidth;');
    expect(shader.fragmentShader).toBe(VIEWMODEL_MASK_GLSL);
    expect(hull.defines?.['HLK_VIEWMODEL']).toBe('');
  });

  it('puts the muzzle at the front of the barrel and casts no shadows', () => {
    expect(model.muzzle.position.toArray()).toEqual([...MUZZLE_POSITION]);
    body.geometry.computeBoundingBox();
    expect(model.muzzle.position.z).toBeLessThanOrEqual(body.geometry.boundingBox!.min.z + 0.01);
    expect(body.castShadow).toBe(false);
    expect(model.hull.castShadow).toBe(false);
  });
});

describe('toon viewmodel mask', () => {
  it('writes alpha 0 only under HLK_VIEWMODEL', () => {
    const shader: ToonShader = {
      vertexShader: '#include <fog_pars_vertex>\n#include <fog_vertex>',
      fragmentShader: 'void main() {\n#include <dithering_fragment>\n}',
      uniforms: {},
    };
    patchToonShader(shader);
    expect(shader.fragmentShader).toContain('#ifdef HLK_VIEWMODEL\ngl_FragColor.a = 0.0;\n#endif');
  });
});

describe('recoilAmount', () => {
  it('kicks to 1, then eases back to 0 by the end of the recoil', () => {
    expect(recoilAmount(0)).toBe(0);
    expect(recoilAmount(RECOIL_KICK_SECONDS)).toBe(1);
    expect(recoilAmount(RECOIL_SECONDS)).toBe(0);
    expect(recoilAmount(-1)).toBe(0);
    expect(recoilAmount(Number.NaN)).toBe(0);
  });

  it('stays within 0 and 1 and only falls after the kick', () => {
    fc.assert(
      fc.property(
        fc.double({ min: RECOIL_KICK_SECONDS, max: RECOIL_SECONDS, noNaN: true }),
        fc.double({ min: RECOIL_KICK_SECONDS, max: RECOIL_SECONDS, noNaN: true }),
        (a, b) => {
          const [early, late] = a <= b ? [a, b] : [b, a];
          expect(recoilAmount(early)).toBeGreaterThanOrEqual(recoilAmount(late));
          expect(recoilAmount(early)).toBeLessThanOrEqual(1);
          expect(recoilAmount(late)).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });
});

describe('Blaster', () => {
  function make(): { blaster: Blaster; camera: PerspectiveCamera; lights: { hemisphere: HemisphereLight; keyLight: DirectionalLight } } {
    const camera = new PerspectiveCamera();
    const lights = { hemisphere: new HemisphereLight(), keyLight: new DirectionalLight() };
    const blaster = new Blaster(camera, buildBlasterModel(createBlasterMaterials()), lights);
    return { blaster, camera, lights };
  }

  it('rests at the bottom right of the view and follows the camera', () => {
    const { blaster, camera } = make();
    camera.position.set(3, 1.6, 7);
    camera.rotation.set(0.1, 0.5, 0, 'YXZ');
    blaster.update(1 / 60);
    const rig = blaster.object.children[0]!;
    expect(rig.position.toArray()).toEqual([3, 1.6, 7]);
    expect(rig.quaternion.equals(camera.quaternion)).toBe(true);
    const root = rig.children[0]!;
    expect(root.position.x).toBeGreaterThan(0);
    expect(root.position.y).toBeLessThan(0);
    expect(root.position.z).toBeLessThan(0);
    expect(root.position.toArray()).toEqual([VIEWMODEL_POSE.x, VIEWMODEL_POSE.y, VIEWMODEL_POSE.z]);
  });

  it('kicks back and flares the chambers on a shot, and is back at rest after 0.12 s', () => {
    const { blaster } = make();
    const root = blaster.object.children[0]!.children[0]!;
    const body = (root.children[0] as unknown as { material: MeshToonMaterial }).material;
    blaster.recoil();
    blaster.update(RECOIL_KICK_SECONDS);
    expect(root.position.z).toBeCloseTo(VIEWMODEL_POSE.z + 0.045, 9);
    expect(root.rotation.x).toBeGreaterThan(VIEWMODEL_POSE.pitch);
    expect(body.emissiveIntensity).toBeCloseTo(CHAMBER_FLASH, 9);
    for (let i = 0; i < 10; i += 1) blaster.update(1 / 60);
    expect(root.position.toArray()).toEqual([VIEWMODEL_POSE.x, VIEWMODEL_POSE.y, VIEWMODEL_POSE.z]);
    expect(body.emissiveIntensity).toBe(CHAMBER_GLOW);
  });

  it('copies the world lights, with the key light pointing the same way', () => {
    const { blaster, lights } = make();
    lights.hemisphere.color.copy(paletteColor('dusk-teal'));
    lights.hemisphere.intensity = 0.7;
    lights.keyLight.color.copy(paletteColor('mist'));
    lights.keyLight.intensity = 1.3;
    lights.keyLight.position.set(10, 20, 30);
    lights.keyLight.target.position.set(10, 0, 30);
    blaster.update(0);
    const hemi = blaster.object.children[1] as HemisphereLight;
    const key = blaster.object.children[2] as DirectionalLight;
    expect(hemi.color.equals(paletteColor('dusk-teal'))).toBe(true);
    expect(hemi.intensity).toBe(0.7);
    expect(key.intensity).toBe(1.3);
    expect(key.castShadow).toBe(false);
    expect(key.position.clone().normalize().equals(new Vector3(0, 1, 0))).toBe(true);
  });

  it('can be hidden', () => {
    const { blaster } = make();
    blaster.setVisible(false);
    expect(blaster.object.visible).toBe(false);
    expect(blaster.visible).toBe(false);
  });
});
