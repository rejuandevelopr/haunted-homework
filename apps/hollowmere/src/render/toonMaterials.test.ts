import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  BoxGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  LinearSRGBColorSpace,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  Object3D,
  RedFormat,
  SRGBColorSpace,
  ShaderChunk,
  ShaderLib,
  Texture,
  type WebGLRenderer,
} from 'three';
import { WALL_POOL_UNIFORMS } from './lanternLights';
import { SURFACE_TOKENS, paletteColor } from './palette';
import { DEFAULT_TIME_OF_DAY } from './timeOfDay';
import {
  CHARACTER_LIGHT_UNIFORMS,
  CHARACTER_RIM_TOKEN,
  DIRECTIONAL_SHADOW_LINE,
  POINT_LIGHT_INFO_LINE,
  FOG_GLOW_UNIFORMS,
  HEIGHT_FOG_FRAGMENT_GLSL,
  HEIGHT_FOG_UNIFORMS,
  HEMISPHERE_HARD_WEIGHT,
  HEMISPHERE_SMOOTH_WEIGHT,
  SPOT_LIGHTS_START_LINE,
  TOON_PROGRAM_CACHE_KEY,
  TOON_RAMP_STEPS,
  TOON_SHADOW_STRENGTH,
  TOON_SHADOW_TINT,
  TOON_SHADOW_UNIFORMS,
  createToonRamp,
  disposeToonMaterials,
  fogFactorAt,
  getToonMaterial,
  getToonRamp,
  isToonMaterial,
  toonify,
  type ToonShader,
} from './toonMaterials';

const geometry = new BoxGeometry();

function materialsOf(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    out.push(...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]));
  });
  return out;
}

function isPaletteColor(material: MeshToonMaterial): boolean {
  return SURFACE_TOKENS.some((token) => paletteColor(token).equals(material.color));
}

afterEach(() => {
  disposeToonMaterials();
});

describe('toon ramp', () => {
  it('is a 3 pixel, single channel, nearest filtered texture', () => {
    const ramp = createToonRamp();
    expect(ramp).toBeInstanceOf(DataTexture);
    expect(ramp.image.width).toBe(3);
    expect(ramp.image.height).toBe(1);
    expect(ramp.format).toBe(RedFormat);
    expect(ramp.minFilter).toBe(NearestFilter);
    expect(ramp.magFilter).toBe(NearestFilter);
    expect(ramp.generateMipmaps).toBe(false);
    expect(Array.from(ramp.image.data as Uint8Array)).toEqual([...TOON_RAMP_STEPS]);
  });

  it('steps go from shadow to light without hitting black', () => {
    const [shadow, mid, light] = TOON_RAMP_STEPS;
    expect(shadow).toBeGreaterThan(0);
    expect(shadow).toBeLessThan(mid);
    expect(mid).toBeLessThan(light);
  });

  it('steps are clearly apart on screen after sRGB encoding', () => {
    const onScreen = TOON_RAMP_STEPS.map((step) => {
      const v = step / 255;
      return new Color().setRGB(v, v, v, LinearSRGBColorSpace).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace).r;
    });
    const [shadow, mid, light] = onScreen as [number, number, number];
    expect(mid - shadow).toBeGreaterThan(0.2);
    expect(light - mid).toBeGreaterThan(0.2);
  });

  it('getToonRamp returns one shared instance', () => {
    expect(getToonRamp()).toBe(getToonRamp());
    expect(createToonRamp()).not.toBe(getToonRamp());
  });
});

describe('getToonMaterial', () => {
  it('snaps an untextured color to the nearest palette token', () => {
    const toon = getToonMaterial(new MeshStandardMaterial({ color: 0xff8000 }));
    expect(toon).toBeInstanceOf(MeshToonMaterial);
    expect(toon.color.equals(paletteColor('pumpkin'))).toBe(true);
    expect(toon.map).toBeNull();
    expect(toon.gradientMap).toBe(getToonRamp());
  });

  it('keeps the atlas map with a white tint', () => {
    const atlas = new Texture();
    const toon = getToonMaterial(new MeshStandardMaterial({ map: atlas, color: 0x123456 }));
    expect(toon.map).toBe(atlas);
    expect(toon.color.getHex()).toBe(0xffffff);
  });

  it('shares one material between equivalent sources', () => {
    const a = getToonMaterial(new MeshStandardMaterial({ color: 0xff8000 }));
    const b = getToonMaterial(new MeshBasicMaterial({ color: 0xf28c28 }));
    const c = getToonMaterial(new MeshStandardMaterial({ color: 0xff8000, side: DoubleSide }));
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it('carries over glow and blend settings', () => {
    const toon = getToonMaterial(
      new MeshStandardMaterial({ emissive: 0xffd27a, emissiveIntensity: 2, transparent: true, opacity: 0.5 }),
    );
    expect(toon.emissive.equals(paletteColor('candle'))).toBe(true);
    expect(toon.emissiveIntensity).toBe(2);
    expect(toon.transparent).toBe(true);
    expect(toon.opacity).toBe(0.5);
  });

  function compileToon(toon: MeshToonMaterial): ToonShader {
    const toonShader = ShaderLib['toon'];
    expect(toonShader).toBeDefined();
    const shader: ToonShader = {
      vertexShader: toonShader!.vertexShader,
      fragmentShader: toonShader!.fragmentShader,
      uniforms: {},
    };
    toon.onBeforeCompile(shader as unknown as Parameters<MeshToonMaterial['onBeforeCompile']>[0], {} as WebGLRenderer);
    return shader;
  }

  it('keeps lantern light and glow out of the moon shadow tint', () => {
    // Fails if a three.js upgrade moves the spot light block, so the capture never silently breaks.
    expect(ShaderChunk.lights_fragment_begin).toContain(SPOT_LIGHTS_START_LINE);
    expect(ShaderChunk.lights_fragment_begin.indexOf('NUM_POINT_LIGHTS > 0')).toBeLessThan(
      ShaderChunk.lights_fragment_begin.indexOf(SPOT_LIGHTS_START_LINE),
    );

    const shader = compileToon(getToonMaterial(new MeshStandardMaterial({ color: 0x4a5a6e })));
    const capture = shader.fragmentShader.indexOf('vec3 hlkPointLight = reflectedLight.directDiffuse;');
    // The last occurrences are the calls inside main (the first ones are the definitions).
    expect(capture).toBeGreaterThan(shader.fragmentShader.lastIndexOf('getPointLightInfo('));
    expect(capture).toBeLessThan(shader.fragmentShader.lastIndexOf('getSpotLightInfo('));
    expect(shader.fragmentShader).toContain('vec3 hlkUnshadowed = totalEmissiveRadiance + hlkPointLight;');
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance += hlkGlow;');
  });

  /** **Validates: Requirements 2, 5** (characters keep their palette color under lantern light) */
  it('lights characters with a neutral lift and a thin warm rim instead of the lantern diffuse', () => {
    // Fails if a three.js upgrade renames the line, so the rim never silently stops working.
    expect(ShaderChunk.lights_fragment_begin).toContain(POINT_LIGHT_INFO_LINE);

    const source = new MeshStandardMaterial({ color: 0xede3cf });
    const character = getToonMaterial(source, null, { character: true });
    expect(character).not.toBe(getToonMaterial(source));
    expect(character.defines?.['HLK_CHARACTER']).toBe('');
    expect(character.userData['character']).toBe(true);
    expect(character.color.equals(paletteColor('bone'))).toBe(true);

    const shader = compileToon(character);
    // The rim sum runs inside the point light loop, before the spot lights.
    const rimSum = shader.fragmentShader.indexOf('hlkRimSum += directLight.color');
    expect(rimSum).toBeGreaterThan(shader.fragmentShader.lastIndexOf('getPointLightInfo('));
    expect(rimSum).toBeLessThan(shader.fragmentShader.lastIndexOf('getSpotLightInfo('));
    // The lift keeps the albedo's own color: the warm point light only sets its strength.
    expect(shader.fragmentShader).toContain('outgoingLight += totalEmissiveRadiance + diffuseColor.rgb * hlkLift;');
    expect(shader.fragmentShader).toContain('outgoingLight = mix( outgoingLight, hlkRimColor,');
    for (const name of Object.keys(CHARACTER_LIGHT_UNIFORMS) as (keyof typeof CHARACTER_LIGHT_UNIFORMS)[]) {
      expect(shader.uniforms[name]).toBe(CHARACTER_LIGHT_UNIFORMS[name]);
    }
    expect(CHARACTER_RIM_TOKEN).toBe('candle');
    expect((CHARACTER_LIGHT_UNIFORMS.hlkRimColor.value as Color).equals(paletteColor('candle'))).toBe(true);
    // A lifted bone stays far under the bloom threshold (1), so it never glows.
    expect(paletteColor('bone').r * CHARACTER_LIGHT_UNIFORMS.hlkCharacterLift.value).toBeLessThan(1);
    expect(character.customProgramCacheKey()).toBe(TOON_PROGRAM_CACHE_KEY);

    // Ground pools win over the character flag; plain materials get neither.
    expect(getToonMaterial(source, null, { lightPools: true, character: true }).defines?.['HLK_CHARACTER']).toBeUndefined();
    expect(getToonMaterial(source).defines?.['HLK_CHARACTER']).toBeUndefined();
  });

  it('passes the character flag through toonify', () => {
    const mesh = toonify(new Mesh<BoxGeometry, Material>(geometry, new MeshStandardMaterial({ color: 0xede3cf })), {
      character: true,
    });
    expect(mesh.material.defines?.['HLK_CHARACTER']).toBe('');
  });

  /** **Validates: Requirements 2, 3** (walls stay cool blue; lantern light reads as hard pools) */
  it('lights walls and props with hard lantern pool bands instead of the smooth point light', () => {
    const shader = compileToon(getToonMaterial(new MeshStandardMaterial({ color: 0x4a5a6e })));
    // The band sum runs inside the point light loop, before the spot lights.
    const band = shader.fragmentShader.indexOf('hlkWallPool += hlkFade * hlkWallPoolBand( hlkLevel );');
    expect(band).toBeGreaterThan(shader.fragmentShader.lastIndexOf('getPointLightInfo('));
    expect(band).toBeLessThan(shader.fragmentShader.lastIndexOf('getSpotLightInfo('));
    expect(shader.fragmentShader).toContain(
      'outgoingLight += totalEmissiveRadiance + hlkWallPoolColor * diffuseColor.rgb * min( hlkWallPool, hlkWallPoolStrength.x );',
    );
    for (const name of Object.keys(WALL_POOL_UNIFORMS) as (keyof typeof WALL_POOL_UNIFORMS)[]) {
      expect(shader.uniforms[name]).toBe(WALL_POOL_UNIFORMS[name]);
    }
    // Ground and character materials keep their own lantern rules: the band code is compiled out for them.
    expect(shader.fragmentShader.split('#if !defined( HLK_LIGHT_POOLS ) && !defined( HLK_CHARACTER )').length - 1).toBe(3);
  });

  it('adds a height fog layer on top of the distance fog', () => {
    const shader = compileToon(getToonMaterial(new MeshStandardMaterial({ color: 0x4a5a6e })));
    expect(shader.vertexShader).toContain('vHlkWorldY = hlkWorld.y;');
    expect(shader.fragmentShader).toContain(HEIGHT_FOG_FRAGMENT_GLSL);
    expect(shader.fragmentShader).not.toContain('#include <fog_fragment>');
    expect(shader.uniforms['hlkHeightFogDensity']).toBe(HEIGHT_FOG_UNIFORMS.hlkHeightFogDensity);

    const night = DEFAULT_TIME_OF_DAY.keys[0]!;
    const height = { density: night.heightFogDensity, base: 0, falloff: 2.5 };
    // Street level at the far end is almost all fog; a roof 9 m up at the same distance gains
    // almost nothing from the mist layer, but the distance fog still flattens it to a silhouette.
    expect(fogFactorAt(40, 0, night.fogDensity, height)).toBeGreaterThan(0.93);
    expect(fogFactorAt(40, 9, night.fogDensity, height)).toBeGreaterThan(0.8);
    expect(fogFactorAt(40, 9, night.fogDensity, height) - fogFactorAt(40, 9, night.fogDensity, { ...height, density: 0 })).toBeLessThan(0.02);
    // Near the player the street stays clear.
    expect(fogFactorAt(3, 0, night.fogDensity, height)).toBeLessThan(0.1);
  });

  it('lights the fog toward the moon with the shared moonlit mist uniforms', () => {
    const shader = compileToon(getToonMaterial(new MeshStandardMaterial({ color: 0x4a5a6e })));
    expect(shader.vertexShader).toContain('vHlkWorldPos = hlkWorld.xyz;');
    expect(shader.fragmentShader).toContain('mix( fogColor, hlkFogGlowColor, hlkFogGlow )');
    for (const name of Object.keys(FOG_GLOW_UNIFORMS) as (keyof typeof FOG_GLOW_UNIFORMS)[]) {
      expect(shader.uniforms[name]).toBe(FOG_GLOW_UNIFORMS[name]);
    }
    expect((FOG_GLOW_UNIFORMS.hlkFogGlowColor.value as Color).equals(paletteColor('mist'))).toBe(true);
    expect(FOG_GLOW_UNIFORMS.hlkFogGlowDirection.value.length()).toBeCloseTo(1);
  });

  it('remaps atlas texels only on textured materials with a remap table', () => {
    const atlas = new Texture();
    const remapped = getToonMaterial(new MeshStandardMaterial({ map: atlas }), 'stone');
    expect(remapped.defines?.['HLK_ATLAS_REMAP']).toBe('');
    expect(remapped).not.toBe(getToonMaterial(new MeshStandardMaterial({ map: atlas })));
    const shader = compileToon(remapped);
    expect(shader.fragmentShader).toContain('diffuseColor.rgb = hlkRemapped.rgb;');
    expect(shader.uniforms['hlkRemapCount']?.value).toBe(9);

    // Untextured colors already snap to the palette, so the remap is ignored.
    const plain = getToonMaterial(new MeshStandardMaterial({ color: 0xff8000 }), 'stone');
    expect(plain.defines?.['HLK_ATLAS_REMAP']).toBeUndefined();
  });

  it('splits hemisphere ambient into two hard tones instead of a smooth gradient', () => {
    // Fails if a three.js upgrade renames the line, so the patch never silently stops working.
    expect(ShaderChunk.lights_pars_begin).toContain(HEMISPHERE_SMOOTH_WEIGHT);

    const shader = compileToon(getToonMaterial(new MeshStandardMaterial({ color: 0xede3cf })));
    expect(shader.fragmentShader).not.toContain('#include <lights_pars_begin>');
    expect(shader.fragmentShader).toContain(HEMISPHERE_HARD_WEIGHT);
    expect(shader.fragmentShader).not.toContain(HEMISPHERE_SMOOTH_WEIGHT);
  });

  it('tints directional shadows toward night-navy at 60 % instead of removing the light', () => {
    // Fails if a three.js upgrade changes the shadow line, so the patch never silently stops working.
    expect(ShaderChunk.lights_fragment_begin).toContain(DIRECTIONAL_SHADOW_LINE);

    const toon = getToonMaterial(new MeshStandardMaterial({ color: 0xede3cf }));
    const shader = compileToon(toon);
    expect(shader.fragmentShader).not.toContain(DIRECTIONAL_SHADOW_LINE);
    expect(shader.fragmentShader).toContain('hlkShadow = min( hlkShadow, ( directLight.visible && receiveShadow ) ? getShadow(');
    expect(shader.fragmentShader).toContain('uniform vec3 hlkShadowTint;');
    // The tint runs after the lighting and before fog (opaque_fragment comes first in the toon shader).
    const tint = shader.fragmentShader.indexOf('outgoingLight = mix( outgoingLight, hlkShadowTint');
    expect(tint).toBeGreaterThan(shader.fragmentShader.indexOf('vec3 outgoingLight ='));
    // fog_fragment is replaced by the height fog chunk, which starts the same way.
    expect(tint).toBeLessThan(shader.fragmentShader.indexOf(HEIGHT_FOG_FRAGMENT_GLSL));

    expect(TOON_SHADOW_TINT).toBe('night-navy');
    expect(TOON_SHADOW_STRENGTH).toBeCloseTo(0.6);
    expect(shader.uniforms['hlkShadowTint']).toBe(TOON_SHADOW_UNIFORMS.hlkShadowTint);
    expect((TOON_SHADOW_UNIFORMS.hlkShadowTint.value as Color).equals(paletteColor('night-navy'))).toBe(true);
    expect(shader.uniforms['hlkShadowStrength']?.value).toBe(TOON_SHADOW_STRENGTH);
    expect(toon.customProgramCacheKey()).toBe(TOON_PROGRAM_CACHE_KEY);
  });

  it('never makes a shadow pure black: a shadowed color keeps 40 % of its lit value', () => {
    const tint = paletteColor(TOON_SHADOW_TINT);
    const lit = paletteColor('stone-blue');
    const shadowed = lit.clone().lerp(tint, TOON_SHADOW_STRENGTH);
    expect(shadowed.r).toBeGreaterThan(0);
    expect(shadowed.getHex()).not.toBe(0);
    // Even a black surface in shadow lands on the tint, not on black.
    expect(new Color(0x000000).lerp(tint, TOON_SHADOW_STRENGTH).getHex()).not.toBe(0);
  });

  it('casts shadows from the faces it draws, so faces turned away from the moon never self shadow', () => {
    expect(getToonMaterial(new MeshStandardMaterial()).shadowSide).toBe(FrontSide);
    expect(getToonMaterial(new MeshStandardMaterial({ side: DoubleSide })).shadowSide).toBe(DoubleSide);
  });

  it('returns toon materials unchanged', () => {
    const toon = getToonMaterial(new MeshStandardMaterial());
    expect(getToonMaterial(toon)).toBe(toon);
    expect(isToonMaterial(toon)).toBe(true);
    expect(isToonMaterial(new MeshToonMaterial())).toBe(false);
  });
});

describe('toonify', () => {
  it('replaces every material in a hierarchy, including material arrays', () => {
    const root = new Group();
    const child = new Mesh(geometry, new MeshStandardMaterial({ color: 0x00ff00, metalness: 1 }));
    const nested = new Mesh(geometry, [
      new MeshStandardMaterial({ map: new Texture() }),
      new MeshBasicMaterial({ color: 0xff0000 }),
    ]);
    child.add(nested);
    root.add(child, new Object3D());

    expect(toonify(root)).toBe(root);

    const materials = materialsOf(root);
    expect(materials).toHaveLength(3);
    for (const material of materials) {
      expect(isToonMaterial(material)).toBe(true);
      expect((material as MeshToonMaterial).gradientMap).toBe(getToonRamp());
    }
    expect(Array.isArray(nested.material)).toBe(true);
  });

  it('converts the root itself when it is a mesh', () => {
    const mesh = toonify(new Mesh(geometry, new MeshStandardMaterial()));
    expect(isToonMaterial(mesh.material as Material)).toBe(true);
  });

  it('disposes replaced materials but not their textures', () => {
    const atlas = new Texture();
    const old = new MeshStandardMaterial({ map: atlas });
    let materialDisposed = 0;
    let textureDisposed = 0;
    old.addEventListener('dispose', () => (materialDisposed += 1));
    atlas.addEventListener('dispose', () => (textureDisposed += 1));

    const root = new Group();
    root.add(new Mesh(geometry, old), new Mesh(geometry, old));
    toonify(root);

    expect(materialDisposed).toBe(1);
    expect(textureDisposed).toBe(0);
  });

  it('can keep the old materials alive', () => {
    const old = new MeshStandardMaterial();
    let disposed = false;
    old.addEventListener('dispose', () => (disposed = true));
    toonify(new Mesh(geometry, old), { disposeOld: false });
    expect(disposed).toBe(false);
  });

  it('is idempotent', () => {
    const mesh = toonify(new Mesh(geometry, new MeshStandardMaterial({ color: 0x6b3e6e })));
    const first = mesh.material;
    toonify(mesh);
    expect(mesh.material).toBe(first);
  });

  /** **Validates: Requirements 2** (every mesh uses the shared toon material, palette colors only) */
  it('property: any hierarchy ends up with only shared toon materials in palette colors', () => {
    const sourceMaterial = fc
      .record({ color: fc.integer({ min: 0, max: 0xffffff }), basic: fc.boolean() })
      .map(({ color, basic }) => (basic ? new MeshBasicMaterial({ color }) : new MeshStandardMaterial({ color })));
    const meshSpec = fc.array(sourceMaterial, { minLength: 1, maxLength: 3 });

    fc.assert(
      fc.property(fc.array(fc.tuple(meshSpec, fc.nat()), { minLength: 1, maxLength: 12 }), (specs) => {
        const root = new Group();
        const nodes: Object3D[] = [root];
        for (const [mats, parentIndex] of specs) {
          const mesh = new Mesh(geometry, mats.length === 1 ? mats[0] : mats);
          nodes[parentIndex % nodes.length]!.add(mesh);
          nodes.push(mesh);
        }

        toonify(root);

        for (const material of materialsOf(root)) {
          expect(isToonMaterial(material)).toBe(true);
          const toon = material as MeshToonMaterial;
          expect(toon.gradientMap).toBe(getToonRamp());
          expect(isPaletteColor(toon)).toBe(true);
        }
      }),
    );
  });
});
