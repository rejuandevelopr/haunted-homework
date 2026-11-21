// The Lantern Blaster model (design "Replaceable models"). This is the only file that knows how the
// blaster looks. It is built in code from low poly shapes for now: brass and riveted dark wood with
// glowing pumpkin glass chambers, held in a cartoon bone mitten. A Blender model can replace it later
// by loading a GLB here and returning the same `BlasterModel` shape; `Blaster.ts` never reads more.
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  CapsuleGeometry,
  CylinderGeometry,
  DataTexture,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  Object3D,
  RGBAFormat,
  SphereGeometry,
  TorusGeometry,
  Euler,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paletteColor, type PaletteToken } from '../../render/palette';
import { getToonMaterial, VIEWMODEL_MASK_GLSL } from '../../render/toonMaterials';

/** The materials the model is drawn with. */
export interface BlasterMaterials {
  /** Shared toon material with vertex colors; the chamber glass glows through its emissive map. */
  readonly body: Material;
  /** Flat ink, back faces, pushed out along the normals: the inverted hull outline. */
  readonly hull: Material;
}

/** What `Blaster.ts` may use. */
export interface BlasterModel {
  /** Model space: the grip hand at the origin, the barrel along -Z, meters. */
  readonly root: Group;
  /** The front of the barrel, where a shot leaves. */
  readonly muzzle: Object3D;
  /**
   * Meshes whose material glows through the pumpkin chamber glass. Their material has an
   * `emissiveIntensity` that `Blaster.ts` raises for a moment on every shot.
   */
  readonly chambers: readonly Mesh[];
  /** The inverted hull outline around the whole model. */
  readonly hull: Mesh;
}

/**
 * Emissive strength of the chamber glass at rest. Pumpkin has a linear luminance of about 0.38, so
 * the glass reads as glowing orange just under the bloom threshold (1); higher values blew it out to a
 * flat yellow tube next to the concept. A shot flares it well past the threshold (`CHAMBER_FLASH`).
 */
export const CHAMBER_GLOW = 1.5;
/** Outline width in meters. About 3 to 4 px at 1080p where the blaster sits (0.4 to 0.6 m away). */
export const HULL_WIDTH = 0.002;
/** Where the shot leaves, in model space. */
export const MUZZLE_POSITION = [0, 0, -0.34] as const;

/** Emissive map texel the glass vertices read (white: full glow), and the one everything else reads (black). */
const GLOW_UV = 0.75;
const PLAIN_UV = 0.25;

/** Brass, dark wood, chamber glass and the cartoon hand, all palette tokens (art-style.md). */
const BRASS: PaletteToken = 'candle';
const BRASS_DARK: PaletteToken = 'pumpkin';
const WOOD: PaletteToken = 'night-navy';
const GLASS: PaletteToken = 'pumpkin';
const HAND: PaletteToken = 'bone';

const RADIAL = 12;

/** A 2 texel emissive mask: left black (no glow), right white (glow). */
function createGlowMask(): DataTexture {
  const texture = new DataTexture(Uint8Array.from([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1, RGBAFormat);
  texture.name = 'blaster-glow-mask';
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The blaster materials: one toon material from the shared toon setup (3 step ramp, shadow band),
 * marked as a viewmodel material so it is its own instance and masks the street's ink lines out,
 * and one flat ink hull material.
 */
export function createBlasterMaterials(): BlasterMaterials {
  const source = new MeshLambertMaterial({
    vertexColors: true,
    emissive: paletteColor(GLASS),
    emissiveMap: createGlowMask(),
    emissiveIntensity: CHAMBER_GLOW,
  });
  const body = getToonMaterial(source, null, { viewmodel: true });
  source.dispose();

  const hull = new MeshBasicMaterial({ name: 'blaster-hull', color: paletteColor('ink'), side: BackSide, fog: false });
  hull.defines = { HLK_VIEWMODEL: '' };
  const hullWidth = { value: HULL_WIDTH };
  hull.onBeforeCompile = (shader) => {
    shader.uniforms['hlkHullWidth'] = hullWidth;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', () => 'uniform float hlkHullWidth;\nvoid main() {')
      .replace('#include <begin_vertex>', () => '#include <begin_vertex>\ntransformed += normalize( normal ) * hlkHullWidth;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', () => VIEWMODEL_MASK_GLSL);
  };
  hull.customProgramCacheKey = () => 'hlk-viewmodel-hull';
  return { body, hull };
}

const _matrix = new Matrix4();
const _quaternion = new Quaternion();
const _euler = new Euler();
const _position = new Vector3();
const _scale = new Vector3();

/**
 * Prepares one part: drops the uvs, paints every vertex with a palette token, points the uvs at
 * the glow or plain texel of the emissive mask, then moves it into place.
 */
function part(
  geometry: BufferGeometry,
  token: PaletteToken,
  glow: boolean,
  position: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
  scale: readonly [number, number, number] = [1, 1, 1],
): BufferGeometry {
  const count = geometry.getAttribute('position').count;
  const color = paletteColor(token);
  const colors = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const u = glow ? GLOW_UV : PLAIN_UV;
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = 0.5;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  _matrix.compose(
    _position.set(position[0], position[1], position[2]),
    _quaternion.setFromEuler(_euler.set(rotation[0], rotation[1], rotation[2])),
    _scale.set(scale[0], scale[1], scale[2]),
  );
  geometry.applyMatrix4(_matrix);
  return geometry;
}

/** A cylinder along Z (its +Y end toward +Z, the back). */
function barrel(rBack: number, rFront: number, length: number): BufferGeometry {
  return new CylinderGeometry(rBack, rFront, length, RADIAL, 1).rotateX(Math.PI / 2);
}

/** Brass rivets: six round each chamber band and a row of four down each side of the wood stock. */
function rivets(): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const rivet = (x: number, y: number, z: number): void => {
    out.push(part(new SphereGeometry(0.007, 6, 4), BRASS, false, [x, y, z]));
  };
  for (const z of [-0.0475, -0.2225]) {
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
      rivet(Math.cos(angle) * 0.071, Math.sin(angle) * 0.071, z);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) rivet(side * 0.056, 0.022, 0.1 - i * 0.045);
  }
  return out;
}

/** Every part of the blaster and the hand, in model space. Low poly: about 2,500 triangles. */
function blasterParts(): BufferGeometry[] {
  const parts: BufferGeometry[] = [
    // Rear brass cap and the hanging ring on top of the stock.
    part(barrel(0.044, 0.05, 0.03), BRASS, false, [0, 0, 0.145]),
    part(new TorusGeometry(0.022, 0.006, 6, 14).rotateY(Math.PI / 2), BRASS, false, [0, 0.078, 0.08]),
    // Dark wood stock.
    part(barrel(0.052, 0.058, 0.19), WOOD, false, [0, 0, 0.035]),
    // Brass bands round the main chamber.
    part(barrel(0.07, 0.07, 0.025), BRASS, false, [0, 0, -0.0475]),
    part(barrel(0.07, 0.07, 0.025), BRASS, false, [0, 0, -0.2225]),
    // The big glowing glass chamber.
    part(barrel(0.062, 0.062, 0.15), GLASS, true, [0, 0, -0.135]),
    // Brass cage rods along the chamber (top, lower left, lower right).
    part(barrel(0.008, 0.008, 0.2), BRASS, false, [0, 0.064, -0.135]),
    part(barrel(0.008, 0.008, 0.2), BRASS, false, [-0.055, -0.032, -0.135]),
    part(barrel(0.008, 0.008, 0.2), BRASS, false, [0.055, -0.032, -0.135]),
    // Pipe arching over the chamber.
    part(new TorusGeometry(0.078, 0.01, 6, 12, Math.PI).rotateY(Math.PI / 2), BRASS_DARK, false, [0, 0.03, -0.135]),
    // Muzzle: tapered brass neck, a wide ring and a glowing front lens.
    part(barrel(0.05, 0.044, 0.065), BRASS_DARK, false, [0, 0, -0.2675]),
    part(barrel(0.058, 0.058, 0.02), BRASS, false, [0, 0, -0.31]),
    part(barrel(0.046, 0.046, 0.016), GLASS, true, [0, 0, -0.328]),
    // Small glowing chamber under the barrel, with brass caps and a bracket.
    part(barrel(0.032, 0.032, 0.07), GLASS, true, [0, -0.078, -0.12]),
    part(barrel(0.037, 0.037, 0.014), BRASS, false, [0, -0.078, -0.078]),
    part(barrel(0.037, 0.037, 0.014), BRASS, false, [0, -0.078, -0.162]),
    part(new BoxGeometry(0.018, 0.03, 0.03), BRASS_DARK, false, [0, -0.05, -0.12]),
    // Dark wood grip, tilted back.
    part(new BoxGeometry(0.034, 0.11, 0.048), WOOD, false, [0, -0.08, 0.005], [-0.35, 0, 0]),
    // Cartoon mitten round the grip, a thumb along the stock and a wrist going off screen.
    part(new SphereGeometry(0.046, 10, 8), HAND, false, [0.008, -0.1, 0.01], [-0.35, 0, 0], [1.15, 0.9, 1.25]),
    part(new CapsuleGeometry(0.014, 0.04, 3, 8).rotateX(Math.PI / 2), HAND, false, [-0.034, -0.062, -0.03]),
    part(barrel(0.036, 0.03, 0.14), HAND, false, [0.02, -0.16, 0.07], [0.7, 0, 0]),
    ...rivets(),
  ];
  return parts;
}

/**
 * Builds the blaster: one merged mesh with the toon material (vertex colors, glowing glass) and
 * one inverted hull mesh around it. Two draw calls in the viewmodel pass.
 */
export function buildBlasterModel(materials: BlasterMaterials): BlasterModel {
  const pieces = blasterParts();
  const merged = mergeGeometries(pieces, false);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error('Lantern Blaster parts could not be merged.');
  merged.computeBoundingSphere();

  // The hull needs one smooth normal per corner, or the pushed out faces split at hard edges.
  const outline = merged.clone();
  outline.deleteAttribute('normal');
  outline.deleteAttribute('color');
  outline.deleteAttribute('uv');
  const hullGeometry = mergeVertices(outline, 1e-4);
  outline.dispose();
  hullGeometry.computeVertexNormals();

  const root = new Group();
  root.name = 'lantern-blaster';
  const body = new Mesh(merged, materials.body);
  body.name = 'lantern-blaster-body';
  const hull = new Mesh(hullGeometry, materials.hull);
  hull.name = 'lantern-blaster-hull';
  for (const mesh of [body, hull]) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // The viewmodel always sits in front of the camera.
    mesh.frustumCulled = false;
  }
  const muzzle = new Object3D();
  muzzle.name = 'lantern-blaster-muzzle';
  muzzle.position.set(...MUZZLE_POSITION);
  root.add(body, hull, muzzle);
  return { root, muzzle, chambers: [body], hull };
}
