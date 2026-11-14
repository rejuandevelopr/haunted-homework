import {
  Color,
  DataTexture,
  FrontSide,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  ShaderChunk,
  type Material,
  type Mesh,
  type Object3D,
  type Side,
  type Texture,
} from 'three';
import { nearestToken, paletteColor, type PaletteToken } from './palette';

/**
 * Brightness of the three ramp steps: shadow, mid, light (0 to 255, linear light).
 * Picked so the bands are evenly spaced on screen after sRGB encoding: about 54 %,
 * 77 % and 100 % brightness. The old 90 / 175 / 255 came out at 63 / 85 / 100 %,
 * so mid and light were hard to tell apart. Shadows stay above black so the palette
 * colors still read in the dark.
 */
export const TOON_RAMP_STEPS = [64, 144, 255] as const;

/** The line in three's hemisphere light that blends sky and ground smoothly by the normal. */
export const HEMISPHERE_SMOOTH_WEIGHT = 'float hemiDiffuseWeight = 0.5 * dotNL + 0.5;';
/** Its replacement: sky color on up facing sides, ground color on down facing sides. */
export const HEMISPHERE_HARD_WEIGHT = 'float hemiDiffuseWeight = step( 0.0, dotNL );';

const HARD_HEMISPHERE_LIGHTS_CHUNK = ShaderChunk.lights_pars_begin.replace(
  HEMISPHERE_SMOOTH_WEIGHT,
  HEMISPHERE_HARD_WEIGHT,
);

/** The line in three's lights chunk that darkens a directional light by its shadow map. */
export const DIRECTIONAL_SHADOW_LINE =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
/** Its replacement: keep the light, only record how much of the fragment is in shadow. */
const DIRECTIONAL_SHADOW_CAPTURE =
  'hlkShadow = min( hlkShadow, ' + DIRECTIONAL_SHADOW_LINE.slice('directLight.color *= '.length, -';'.length) + ' );';

const SHADOW_LIGHTS_CHUNK =
  'float hlkShadow = 1.0;\n' + ShaderChunk.lights_fragment_begin.replace(DIRECTIONAL_SHADOW_LINE, () => DIRECTIONAL_SHADOW_CAPTURE);

/**
 * Toon shadow band (art-style.md): cast shadows are never black. A shadowed
 * fragment keeps its toon lighting and leans `TOON_SHADOW_STRENGTH` of the way
 * toward the `TOON_SHADOW_TINT` token. The soft PCF result is thresholded into a
 * hard edge, so the shadow reads as one flat band and filter noise never shows.
 */
export const TOON_SHADOW_TINT: PaletteToken = 'night-navy';
export const TOON_SHADOW_STRENGTH = 0.6;
/** Shadow map coverage where the band edge starts and ends (about one pixel of smoothing). */
export const TOON_SHADOW_EDGE = [0.4, 0.6] as const;

/** Shared by every toon material, so the tint can be changed in one place at runtime. */
export const TOON_SHADOW_UNIFORMS = {
  hlkShadowTint: { value: paletteColor(TOON_SHADOW_TINT) },
  hlkShadowStrength: { value: TOON_SHADOW_STRENGTH },
};

const SHADOW_BAND_GLSL = /* glsl */ `
float hlkShadowBand = 1.0 - smoothstep( ${TOON_SHADOW_EDGE[0].toFixed(2)}, ${TOON_SHADOW_EDGE[1].toFixed(2)}, hlkShadow );
outgoingLight = mix( outgoingLight, hlkShadowTint, hlkShadowStrength * hlkShadowBand );
#include <opaque_fragment>`;

const SHADOW_BAND_UNIFORMS_GLSL = 'uniform vec3 hlkShadowTint;\nuniform float hlkShadowStrength;\nvoid main() {';

/** Bumped whenever the shader patch changes, so three never reuses an old program. */
export const TOON_PROGRAM_CACHE_KEY = 'hlk-toon-hard-hemi-shadow-band';

/** The parts of three's shader object the patch touches. */
export interface ToonShader {
  fragmentShader: string;
  uniforms: Record<string, { value: unknown }>;
}

/**
 * `onBeforeCompile` for every toon material.
 * - Hard hemisphere: the gradient map only bands direct lights. Three adds hemisphere
 *   light as a smooth gradient on top, which blurs the bands on curved shapes, so the
 *   ambient is split into two hard tones instead.
 * - Shadow band: directional shadows tint toward night-navy instead of removing the
 *   light (see TOON_SHADOW_TINT).
 */
export function patchToonShader(shader: ToonShader): void {
  // Function replacements, so "$" in three's chunks is never read as a pattern.
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_pars_begin>', () => HARD_HEMISPHERE_LIGHTS_CHUNK)
    .replace('#include <lights_fragment_begin>', () => SHADOW_LIGHTS_CHUNK)
    .replace('#include <opaque_fragment>', () => SHADOW_BAND_GLSL)
    .replace('void main() {', () => SHADOW_BAND_UNIFORMS_GLSL);
  shader.uniforms['hlkShadowTint'] = TOON_SHADOW_UNIFORMS.hlkShadowTint;
  shader.uniforms['hlkShadowStrength'] = TOON_SHADOW_UNIFORMS.hlkShadowStrength;
}

/** Token used when a source material has no color at all. */
const FALLBACK_TOKEN: PaletteToken = 'bone';

let ramp: DataTexture | null = null;

/** Builds a new 3 pixel ramp texture. Prefer `getToonRamp()`, which is shared. */
export function createToonRamp(): DataTexture {
  const texture = new DataTexture(Uint8Array.from(TOON_RAMP_STEPS), TOON_RAMP_STEPS.length, 1, RedFormat);
  texture.name = 'toon-ramp';
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  // One byte per pixel: rows are not 4 byte aligned.
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The single ramp texture shared by every toon material. */
export function getToonRamp(): DataTexture {
  ramp ??= createToonRamp();
  return ramp;
}

/** Fields read from the original material. All optional: any material type is accepted. */
interface SourceMaterialFields {
  color?: Color;
  map?: Texture | null;
  emissive?: Color;
  emissiveMap?: Texture | null;
  emissiveIntensity?: number;
  vertexColors?: boolean;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  side?: Side;
}

const cache = new Map<string, MeshToonMaterial>();
const created = new WeakSet<Material>();

/** True for materials made by this module. */
export function isToonMaterial(material: Material): material is MeshToonMaterial {
  return created.has(material);
}

/**
 * Returns the shared toon material that replaces `source`. Sources with the same
 * map, palette colors and blend settings get the same material instance.
 */
export function getToonMaterial(source: Material): MeshToonMaterial {
  if (isToonMaterial(source)) return source;

  const s = source as Material & SourceMaterialFields;
  const map = s.map ?? null;
  // With an atlas map the texture carries the color, so the tint stays white.
  const colorToken = map ? null : s.color ? nearestToken(s.color) : FALLBACK_TOKEN;
  // A black emissive color means no glow (three multiplies the emissive map by it).
  const emissiveToken = s.emissive && s.emissive.getHex() !== 0 ? nearestToken(s.emissive) : null;
  const emissiveMap = emissiveToken ? (s.emissiveMap ?? null) : null;
  const emissiveIntensity = emissiveToken ? (s.emissiveIntensity ?? 1) : 1;
  const transparent = s.transparent ?? false;
  const opacity = s.opacity ?? 1;
  const alphaTest = s.alphaTest ?? 0;
  const side = s.side ?? FrontSide;
  const vertexColors = s.vertexColors ?? false;

  const key = [
    map?.uuid ?? '-',
    colorToken ?? 'white',
    emissiveMap?.uuid ?? '-',
    emissiveToken ?? '-',
    emissiveIntensity,
    transparent,
    opacity,
    alphaTest,
    side,
    vertexColors,
  ].join('|');

  const cached = cache.get(key);
  if (cached) return cached;

  const material = new MeshToonMaterial({
    name: `toon:${colorToken ?? map?.name ?? 'map'}`,
    gradientMap: getToonRamp(),
    map,
    color: colorToken ? paletteColor(colorToken) : new Color(0xffffff),
    emissiveMap,
    emissive: emissiveToken ? paletteColor(emissiveToken) : new Color(0x000000),
    emissiveIntensity,
    transparent,
    opacity,
    alphaTest,
    side,
    // Cast shadows from the same faces that are drawn. Three defaults to back faces,
    // which made faces turned slightly away from the moon (still in the toon mid
    // band) test against their own depth: the heavy stripes. With front faces, lit
    // faces are cleared by the normal bias and faces turned away are reliably in shadow.
    shadowSide: side,
    vertexColors,
  });
  material.onBeforeCompile = patchToonShader;
  material.customProgramCacheKey = () => TOON_PROGRAM_CACHE_KEY;
  created.add(material);
  cache.set(key, material);
  return material;
}

export interface ToonifyOptions {
  /**
   * Dispose the replaced materials. Default true. Textures are never disposed,
   * because the toon materials reuse the atlas maps.
   */
  disposeOld?: boolean;
}

function isMesh(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true;
}

/**
 * Replaces every material on every mesh under `root` (including `root`) with
 * the shared toon material. Handles material arrays. Safe to call twice.
 */
export function toonify<T extends Object3D>(root: T, options: ToonifyOptions = {}): T {
  const disposeOld = options.disposeOld ?? true;
  const replaced = new Set<Material>();

  const convert = (material: Material): MeshToonMaterial => {
    const toon = getToonMaterial(material);
    if (toon !== material) replaced.add(material);
    return toon;
  };

  root.traverse((object) => {
    if (!isMesh(object)) return;
    object.material = Array.isArray(object.material)
      ? object.material.map(convert)
      : convert(object.material);
  });

  if (disposeOld) {
    for (const material of replaced) material.dispose();
  }
  return root;
}

/** Disposes every cached toon material and the shared ramp. For teardown and tests. */
export function disposeToonMaterials(): void {
  for (const material of cache.values()) material.dispose();
  cache.clear();
  ramp?.dispose();
  ramp = null;
}
