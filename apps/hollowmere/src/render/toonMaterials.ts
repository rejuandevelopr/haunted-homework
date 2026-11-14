import {
  Color,
  DataTexture,
  FrontSide,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  type Material,
  type Mesh,
  type Object3D,
  type Side,
  type Texture,
} from 'three';
import { nearestToken, paletteColor, type PaletteToken } from './palette';

/**
 * Brightness of the three ramp steps: shadow, mid, light (0 to 255).
 * Shadows stay above black so the palette colors still read in the dark.
 */
export const TOON_RAMP_STEPS = [90, 175, 255] as const;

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
    vertexColors,
  });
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
