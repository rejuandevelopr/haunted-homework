// The Pumpkin Warden model (design 5.9 and "Replaceable models"). This is the only file that knows how the boss
// looks. It is composed in code from two KayKit parts: the Skeleton_Warrior body (skull, jaw, eyes and helmet
// left out) and the jack o' lantern as a big head with a witch hat, plus a hand that holds the scroll. A Blender
// model can replace it later by loading a GLB here and returning the same `PumpkinWardenModel` shape;
// `PumpkinWarden.ts` and the rules never read more than the named parts.
//
// Outlines: the boss has an inverted hull (art-style.md, requirement 16.11): the same geometry again, back faces
// only, pushed out along its smooth normals in view space, flat ink. Because the hull reuses the exact geometry
// of the body, the screen space edge pass (which draws every mesh with its normal material) sees the same depth
// and normals as without it.
//
// Cracks (requirement 16.5): `shellMaterial` is its own copy of the `jack` toon material with one extra map, an
// equirect canvas of ink lines, mapped by the vertex direction from the pumpkin's center. `PumpkinWarden` draws
// the crack stages into that canvas.
import {
  AnimationClip,
  AnimationMixer,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  QuaternionKeyframeTrack,
  SRGBColorSpace,
  SkinnedMesh,
  Vector3,
  type Bone,
  type KeyframeTrack,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { atlasRemapUniforms } from '../../render/atlasRemap';
import { paletteColor } from '../../render/palette';
import { TOON_PROGRAM_CACHE_KEY, getToonMaterial, patchToonShader } from '../../render/toonMaterials';
import { findClip, fitSkinnedBounds, mergeSkinnedParts, prepareCharacter } from '../characterModel';

/** The loaded parts the model is composed from: clones, so the model owns them. */
export interface PumpkinWardenAssets {
  /** A clone of `skeleton_warrior`. */
  readonly body: Object3D;
  /** A clone of `pumpkin_jack`. */
  readonly head: Object3D;
  /** The Rig_Medium general clips (Idle_A, Interact, Throw, Death_A). */
  readonly clips: readonly AnimationClip[];
}

/** The canvas calls the crack map uses. A browser `CanvasRenderingContext2D` fits. */
export type CrackContext2D = Pick<
  CanvasRenderingContext2D,
  'clearRect' | 'strokeStyle' | 'lineWidth' | 'lineJoin' | 'lineCap' | 'beginPath' | 'moveTo' | 'lineTo' | 'stroke'
>;

/** A canvas the cracks can be drawn on: an `HTMLCanvasElement`, or a stand in for tests. */
export interface CrackCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): CrackContext2D | null;
}

export interface PumpkinWardenMaterials {
  /** Flat ink, back faces, pushed out along `hlkHullNormal` in view space: the inverted hull outline. */
  readonly hull: Material;
  /** The equirect crack map. Its image is a `CrackCanvas`; draw into it and set `needsUpdate`. */
  readonly crackMap: CanvasTexture;
}

/** What `PumpkinWarden.ts` may use. */
export interface PumpkinWardenModel {
  /** Model space: the feet at the origin, facing +Z, in rig meters (`WARDEN_SCALE` is applied to this group). */
  readonly root: Group;
  /** The pumpkin head, with its witch hat. It follows the rig's head bone. */
  readonly head: Object3D;
  /** At the right hand, aligned with the model axes in the held pose: the scroll goes here. */
  readonly scrollHand: Object3D;
  /** The pumpkin shell's own material: toon, with the crack map. */
  readonly shellMaterial: Material;
  /** The inverted hull meshes: the body and the head. */
  readonly hulls: readonly Mesh[];
  /** Names of the clips in `root.animations`. */
  readonly clips: { readonly idle: string; readonly windUp: string; readonly burst: string };
}

/** Size of the warden: the rig is about 2.2 m with its skull, this puts the whole figure near 3 m. */
export const WARDEN_SCALE = 1.6;
/** Scale of the jack o' lantern (it is 1.5 m wide at scale 1), and where its base sits on the neck. */
export const PUMPKIN_SCALE = 0.8;
export const PUMPKIN_BASE_Y = 1.2;
/** Height of the pumpkin in rig meters (1.3 m at scale 1). */
export const PUMPKIN_HEIGHT = 1.3 * PUMPKIN_SCALE;
/** Outline width in meters. About 3 to 4 px at 1080p at 10 m. */
export const HULL_WIDTH = 0.035;

/** Crack map size: equirect, small. */
export const CRACK_WIDTH_PX = 512;
export const CRACK_HEIGHT_PX = 256;

/** The meshes of the warrior that are dropped: the skull, the jaw, the eyes and the helmet. */
export const SKULL_PARTS = /_(Head|Jaw|Eyes|Helmet)$/;

/** Names of the clips the warden reads from the Rig_Medium general file. */
export const WARDEN_SOURCE_CLIPS = { idle: 'Idle_A', held: 'Interact', throw: 'Throw', burst: 'Death_A' } as const;
/** Names of the clips the model makes. */
export const WARDEN_CLIPS = { idle: 'Warden_Idle', windUp: 'Warden_WindUp', burst: 'Warden_Burst' } as const;
/** Moment of the `Interact` clip where the right arm holds the scroll out in front. */
export const HELD_POSE_TIME = 0.45;
/** The right arm tracks of the rig (sanitized bone names, as three loads them). */
const RIGHT_ARM_TRACK = /^(upperarm|lowerarm|wrist|hand)r\.quaternion$/;

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

/** GLSL: the hull pushes each vertex along its smooth normal in view space, after skinning. */
export const HULL_VERTEX_DECLARATIONS = 'attribute vec3 hlkHullNormal;\nuniform float hlkHullWidth;\n';
export const HULL_PROJECT_GLSL = /* glsl */ `
#ifdef USE_SKINNING
vec3 hlkHullDir = objectNormal;
#else
vec3 hlkHullDir = hlkHullNormal;
#endif
vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
mvPosition.xyz += normalize( normalMatrix * hlkHullDir ) * hlkHullWidth;
gl_Position = projectionMatrix * mvPosition;`;

/** The one hull material for every hull of the boss. */
export function createHullMaterial(): MeshBasicMaterial {
  const hull = new MeshBasicMaterial({ name: 'warden-hull', color: paletteColor('ink'), side: BackSide, fog: false });
  const width = { value: HULL_WIDTH };
  hull.onBeforeCompile = (shader) => {
    shader.uniforms['hlkHullWidth'] = width;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', () => HULL_VERTEX_DECLARATIONS + 'void main() {')
      .replace('#include <beginnormal_vertex>', () => 'vec3 objectNormal = vec3( hlkHullNormal );')
      .replace('#include <project_vertex>', () => HULL_PROJECT_GLSL);
  };
  hull.customProgramCacheKey = () => 'hlk-warden-hull';
  return hull;
}

function createCanvas(): CrackCanvas {
  return document.createElement('canvas');
}

/**
 * The materials the model needs that do not depend on the loaded parts: the hull and the crack map. The crack
 * canvas starts empty (no cracks). Tests pass a stand in canvas.
 */
export function createPumpkinWardenMaterials(canvas: CrackCanvas = createCanvas()): PumpkinWardenMaterials {
  canvas.width = CRACK_WIDTH_PX;
  canvas.height = CRACK_HEIGHT_PX;
  const crackMap = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
  crackMap.name = 'warden-cracks';
  crackMap.colorSpace = SRGBColorSpace;
  return { hull: createHullMaterial(), crackMap };
}

/** GLSL: the crack map is read by the direction from the pumpkin's center (equirect, front is the middle). */
export const CRACK_VERTEX_DECLARATIONS = 'varying vec3 vHlkCrackPos;\n';
export const CRACK_FRAGMENT_DECLARATIONS = 'uniform sampler2D hlkCrackMap;\nuniform vec3 hlkCrackInk;\nvarying vec3 vHlkCrackPos;\n';
export const CRACK_COLOR_GLSL = /* glsl */ `#include <color_fragment>
{
  vec3 hlkDir = normalize( vHlkCrackPos );
  vec2 hlkCrackUv = vec2( atan( hlkDir.x, hlkDir.z ) / 6.28318530718 + 0.5, asin( clamp( hlkDir.y, -1.0, 1.0 ) ) / 3.14159265359 + 0.5 );
  float hlkCrack = texture2D( hlkCrackMap, hlkCrackUv ).a;
  diffuseColor.rgb = mix( diffuseColor.rgb, hlkCrackInk, hlkCrack );
  hlkGlow *= 1.0 - hlkCrack;
}`;

/**
 * The shell's own copy of the `jack` toon material (the shared one is also on the doorsteps of the street), with
 * `crackMap` added: where the map has ink, the shell is ink and does not glow.
 */
export function createShellMaterial(source: Material, crackMap: Texture): MeshToonMaterial {
  const shared = getToonMaterial(source, 'jack');
  const shell = shared.clone();
  shell.name = 'warden-shell';
  shell.defines = { ...shared.defines };
  shell.userData = { ...shared.userData, crackMap };
  const remap = atlasRemapUniforms('jack');
  const uniforms = { hlkCrackMap: { value: crackMap }, hlkCrackInk: { value: paletteColor('ink') } };
  shell.onBeforeCompile = (shader) => {
    patchToonShader(shader, remap);
    shader.uniforms['hlkCrackMap'] = uniforms.hlkCrackMap;
    shader.uniforms['hlkCrackInk'] = uniforms.hlkCrackInk;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', () => CRACK_VERTEX_DECLARATIONS + 'void main() {')
      .replace('#include <begin_vertex>', () => '#include <begin_vertex>\nvHlkCrackPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', () => CRACK_FRAGMENT_DECLARATIONS + 'void main() {')
      .replace('#include <color_fragment>', () => CRACK_COLOR_GLSL);
  };
  shell.customProgramCacheKey = () => TOON_PROGRAM_CACHE_KEY + '-warden-shell';
  return shell;
}

// ---------------------------------------------------------------------------
// Hulls
// ---------------------------------------------------------------------------

/**
 * Adds `hlkHullNormal` to the geometry: its normals averaged over vertices that share a position, so a hull
 * pushed along them stays closed at hard edges and uv seams. Returns the geometry.
 */
export function addHullNormals(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const count = position.count;
  const sums = new Map<string, [number, number, number]>();
  const keys: string[] = new Array<string>(count);
  for (let i = 0; i < count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 2000)).join(',');
    keys[i] = key;
    const sum = sums.get(key) ?? [0, 0, 0];
    sum[0] += normal.getX(i);
    sum[1] += normal.getY(i);
    sum[2] += normal.getZ(i);
    sums.set(key, sum);
  }
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = sums.get(keys[i]!)!;
    const length = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / length;
    out[i * 3 + 1] = y / length;
    out[i * 3 + 2] = z / length;
  }
  geometry.setAttribute('hlkHullNormal', new Float32BufferAttribute(out, 3));
  return geometry;
}

function isMesh(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true;
}

function isSkinned(object: Object3D): object is SkinnedMesh {
  return (object as SkinnedMesh).isSkinnedMesh === true;
}

/** A hull next to `source`: the same geometry and transform, the hull material. Skinned meshes share their rig. */
function addHull(source: Mesh, material: Material): Mesh {
  let hull: Mesh;
  if (isSkinned(source)) {
    const skinned = new SkinnedMesh(source.geometry, material);
    skinned.bind(source.skeleton, source.bindMatrix);
    hull = skinned;
  } else {
    hull = new Mesh(source.geometry, material);
  }
  hull.name = source.name + '-hull';
  hull.position.copy(source.position);
  hull.quaternion.copy(source.quaternion);
  hull.scale.copy(source.scale);
  hull.castShadow = false;
  hull.receiveShadow = false;
  source.parent?.add(hull);
  return hull;
}

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------

/** The right arm of `clip` frozen at `time`, as constant tracks over `duration`. */
function heldArmTracks(clip: AnimationClip, time: number, duration: number): KeyframeTrack[] {
  const out: KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    if (!RIGHT_ARM_TRACK.test(track.name)) continue;
    // `createInterpolant` exists on every keyframe track at runtime but is missing from the typings.
    const interpolant = (track as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant();
    const value = Array.from(interpolant.evaluate(time));
    out.push(new QuaternionKeyframeTrack(track.name, [0, duration], [...value, ...value]));
  }
  return out;
}

/** `clip` with its right arm tracks replaced by the held pose. */
function withHeldArm(name: string, clip: AnimationClip, held: readonly KeyframeTrack[]): AnimationClip {
  const kept = clip.tracks.filter((track) => !RIGHT_ARM_TRACK.test(track.name));
  const arm = held.map((track) => {
    const value = Array.from(track.values.slice(0, 4));
    return new QuaternionKeyframeTrack(track.name, [0, clip.duration], [...value, ...value]);
  });
  return new AnimationClip(name, clip.duration, [...kept, ...arm]);
}

/**
 * The three clips of the warden, made from the rig's general clips: an idle and a wind up (the left arm throws)
 * with the right arm holding the scroll out, and the fall of `Death_A` for the burst.
 */
export function buildWardenClips(source: readonly AnimationClip[]): AnimationClip[] {
  const idle = findClip(source, WARDEN_SOURCE_CLIPS.idle, /idle/i, 'idle clip');
  const interact = findClip(source, WARDEN_SOURCE_CLIPS.held, /interact/i, 'held pose clip');
  const throwing = findClip(source, WARDEN_SOURCE_CLIPS.throw, /throw/i, 'wind up clip');
  const burst = findClip(source, WARDEN_SOURCE_CLIPS.burst, /death/i, 'burst clip');
  const held = heldArmTracks(interact, HELD_POSE_TIME, idle.duration);
  return [
    withHeldArm(WARDEN_CLIPS.idle, idle, held),
    withHeldArm(WARDEN_CLIPS.windUp, throwing, held),
    new AnimationClip(WARDEN_CLIPS.burst, burst.duration, burst.tracks.map((track) => track.clone())),
  ];
}

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

function findBone(root: Object3D, pattern: RegExp, label: string): Bone {
  let found: Bone | null = null;
  root.traverse((object) => {
    if (found === null && (object as Bone).isBone === true && pattern.test(object.name)) found = object as Bone;
  });
  if (found === null) throw new Error(`The Pumpkin Warden rig has no ${label} bone.`);
  return found;
}

/** The witch hat: a brim and a cone in one mesh, dusk-teal like the cloak of the concept. */
function buildHat(): Mesh {
  const brim = new CylinderGeometry(0.8, 0.8, 0.06, 14, 1);
  const cone = new ConeGeometry(0.5, 0.95, 12, 1);
  cone.translate(0, 0.505, 0);
  const merged = mergeGeometries([brim, cone], false);
  brim.dispose();
  cone.dispose();
  if (merged === null) throw new Error('The Pumpkin Warden hat does not merge.');
  const material = getToonMaterial(new MeshBasicMaterial({ color: paletteColor('dusk-teal') }), null, { character: true });
  const hat = new Mesh(merged, material);
  hat.name = 'warden-hat';
  hat.castShadow = true;
  hat.receiveShadow = true;
  hat.rotation.z = 0.09;
  hat.position.set(0, PUMPKIN_HEIGHT - 0.06, 0);
  return hat;
}

const _matrix = new Matrix4();
const _inverse = new Matrix4();
const _place = new Matrix4();
const _target = new Vector3();

/**
 * Puts `child` under `bone` so that, in the pose the rig is in now, its world transform (relative to `root`) is
 * `world`. The bone's own axes do not matter.
 */
function mountOnBone(child: Object3D, bone: Bone, world: Matrix4): void {
  bone.updateWorldMatrix(true, false);
  _inverse.copy(bone.matrixWorld).invert();
  _matrix.multiplyMatrices(_inverse, world);
  _matrix.decompose(child.position, child.quaternion, child.scale);
  bone.add(child);
}

/**
 * Builds the Pumpkin Warden from the loaded parts. The rig is left in the held pose (the first frame of the idle
 * clip), so bounds and mounts are right before the first frame. Loading and cloning are the caller's job, so
 * this runs without a network.
 */
export function buildPumpkinWardenModel(assets: PumpkinWardenAssets, materials: PumpkinWardenMaterials): PumpkinWardenModel {
  const root = new Group();
  root.name = 'pumpkin-warden';

  // The body: the warrior without its skull, merged into one skinned mesh, with its hull.
  const { body } = assets;
  const dropped: Object3D[] = [];
  body.traverse((object) => {
    if (SKULL_PARTS.test(object.name)) dropped.push(object);
  });
  for (const object of dropped) object.removeFromParent();
  prepareCharacter(body, 'skeleton_warrior');
  mergeSkinnedParts(body);
  root.add(body);
  const hulls: Mesh[] = [];
  const skinned: SkinnedMesh[] = [];
  body.traverse((object) => {
    if (isSkinned(object)) skinned.push(object);
  });
  for (const part of skinned) {
    part.geometry = addHullNormals(part.geometry.clone());
    hulls.push(addHull(part, materials.hull));
  }

  // The animation: the idle clip holds the right arm out; pose the rig in it before mounting anything.
  const animations = buildWardenClips(assets.clips);
  root.animations = animations;
  const mixer = new AnimationMixer(root);
  mixer.clipAction(animations[0]!).play();
  mixer.update(0);
  root.updateMatrixWorld(true);

  // The head: a big jack o' lantern on the neck, with a witch hat. Its shell has the crack map.
  const head = new Group();
  head.name = 'warden-head';
  const holder = new Group();
  holder.name = 'warden-pumpkin';
  holder.scale.setScalar(PUMPKIN_SCALE);
  holder.add(assets.head);
  head.add(holder, buildHat());
  let shell: Material | null = null;
  const jackMeshes: Mesh[] = [];
  assets.head.traverse((object) => {
    if (isMesh(object)) jackMeshes.push(object);
  });
  for (const mesh of jackMeshes) {
    const source = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    shell ??= createShellMaterial(source, materials.crackMap);
    mesh.geometry = addHullNormals(mesh.geometry.clone());
    mesh.material = shell;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    hulls.push(addHull(mesh, materials.hull));
  }
  if (shell === null) throw new Error('The Pumpkin Warden head has no mesh.');
  mountOnBone(head, findBone(body, /^head$/, 'head'), _place.makeTranslation(0, PUMPKIN_BASE_Y, 0));

  // The scroll hand: at the right hand slot, with the model's axes in the held pose.
  const scrollHand = new Group();
  scrollHand.name = 'warden-scroll-hand';
  const slot = findBone(body, /^handslot\.?r$/, 'right hand slot');
  slot.updateWorldMatrix(true, false);
  _target.setFromMatrixPosition(slot.matrixWorld);
  mountOnBone(scrollHand, slot, _place.makeTranslation(_target.x, _target.y, _target.z));

  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    object.frustumCulled = false;
  });
  fitSkinnedBounds(body);

  return { root, head, scrollHand, shellMaterial: shell, hulls, clips: WARDEN_CLIPS };
}
