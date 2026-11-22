// Shared setup for KayKit characters (the look test `EnemyPreview` and the `SkeletonPool`): glowing eyes, the
// shared toon material with the character rim, shadows, animation clip lookup, merging skinned parts that share
// a rig into one draw, and culling spheres that fit the animated pose. No DOM.
import {
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  Matrix4,
  SkinnedMesh,
  Vector3,
  type AnimationClip,
  type InterleavedBufferAttribute,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import { getKitEntry, type KitKey } from '../level/kitRegistry';
import { toonify } from '../render/toonMaterials';

/** Emissive strength of the glowing eyes: above the bloom threshold, so they glow in the dark. */
export const ENEMY_EYE_GLOW = 2.2;

/** Bounding spheres are taken in the first pose and padded, so an animation never culls a limb. */
export const SKINNED_BOUNDS_PADDING = 1.25;

/**
 * The clip named `preferred`, else the first clip whose name matches `pattern`. Throws when there is none.
 * `label` names the clip kind in the error ("idle clip", "walk clip").
 */
export function findClip(
  clips: readonly AnimationClip[],
  preferred: string,
  pattern: RegExp,
  label = 'clip',
): AnimationClip {
  const clip = clips.find((c) => c.name === preferred) ?? clips.find((c) => pattern.test(c.name));
  if (!clip) {
    throw new Error(`No ${label} ("${preferred}") among: ${clips.map((c) => c.name).join(', ') || 'none'}`);
  }
  return clip;
}

function isMesh(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true;
}

function materialsOf(mesh: Mesh): Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/** Raises the emissive strength of glowing source materials (the eyes) before they are converted. */
function boostGlow(model: Object3D): void {
  model.traverse((object) => {
    if (!isMesh(object)) return;
    for (const material of materialsOf(object)) {
      const m = material as Material & { emissive?: { getHex(): number }; emissiveIntensity?: number };
      if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = ENEMY_EYE_GLOW;
    }
  });
}

/**
 * Converts a character clone to the shared toon material (character rim: lantern light never tints the
 * bones, it only draws a warm rim), makes the eyes glow, and lets every mesh cast and receive shadows.
 * Runs once per clone, at load.
 */
export function prepareCharacter(model: Object3D, kit: KitKey): void {
  const { remap, meshRemap } = getKitEntry(kit);
  boostGlow(model);
  toonify(model, { character: true, ...(remap ? { remap } : {}), ...(meshRemap ? { meshRemap } : {}) });
  model.traverse((object) => {
    if (!isMesh(object)) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
}

/**
 * Fits the culling sphere of every skinned mesh to the current pose, padded by `SKINNED_BOUNDS_PADDING`.
 * Pose the rig first (`mixer.update(0)`) and update the world matrices.
 */
export function fitSkinnedBounds(model: Object3D): void {
  model.traverse((object) => {
    const skinned = object as SkinnedMesh;
    if (skinned.isSkinnedMesh !== true) return;
    skinned.skeleton.update();
    skinned.computeBoundingSphere();
    if (skinned.boundingSphere) skinned.boundingSphere.radius *= SKINNED_BOUNDS_PADDING;
  });
}

type AnyAttribute = BufferAttribute | InterleavedBufferAttribute;

/** Largest difference between two inverse bind matrices that still counts as equal. */
const IBM_TOLERANCE = 1e-4;

function sameElements(a: ArrayLike<number>, b: ArrayLike<number>, tolerance = 1e-5): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > tolerance) return false;
  return true;
}

/** True when both geometries are indexed with the same attribute names and sizes, and have no morph targets. */
function sameGeometryShape(a: BufferGeometry, b: BufferGeometry): boolean {
  if (a.index === null || b.index === null) return false;
  const names = Object.keys(a.attributes);
  if (names.length !== Object.keys(b.attributes).length) return false;
  for (const name of names) {
    const other = b.attributes[name];
    if (other === undefined || other.itemSize !== a.attributes[name]!.itemSize) return false;
  }
  return Object.keys(a.morphAttributes).length === 0 && Object.keys(b.morphAttributes).length === 0;
}

/**
 * The transform `T` with `IBM_b[j] = IBM_a[j] * T` for every bone `j`, or null when the two parts do not
 * deform with the same rig at the same place, or when `T` is not one transform for all bones.
 *
 * Optimised models (gltfpack) quantize every part to 16 bit positions of its own range, and fold the
 * range into that part's inverse bind matrices, so the parts of one character have different matrices
 * that differ by one scale and shift. Multiplying the vertices of `b` by `T` puts them in the space of the
 * matrices of `a`, so both can share one skeleton.
 */
function rigTransform(a: SkinnedMesh, b: SkinnedMesh, out: Matrix4): Matrix4 | null {
  if (a.parent !== b.parent || a.material !== b.material || Array.isArray(a.material)) return null;
  if (a.bindMode !== b.bindMode || a.castShadow !== b.castShadow || a.receiveShadow !== b.receiveShadow) return null;
  if (!sameElements(a.matrix.elements, b.matrix.elements)) return null;
  if (!sameElements(a.bindMatrix.elements, b.bindMatrix.elements)) return null;
  if (!sameGeometryShape(a.geometry, b.geometry)) return null;
  const bonesA = a.skeleton.bones;
  const bonesB = b.skeleton.bones;
  if (bonesA.length === 0 || bonesA.length !== bonesB.length) return null;
  for (let i = 0; i < bonesA.length; i++) if (bonesA[i] !== bonesB[i]) return null;

  out.copy(a.skeleton.boneInverses[0]!).invert().multiply(b.skeleton.boneInverses[0]!);
  const check = new Matrix4();
  for (let i = 1; i < bonesA.length; i++) {
    check.multiplyMatrices(a.skeleton.boneInverses[i]!, out);
    if (!sameElements(check.elements, b.skeleton.boneInverses[i]!.elements, IBM_TOLERANCE)) return null;
  }
  return out;
}

/** Copies one attribute into float arrays (undoing quantization and interleaving), `count` values of `itemSize`. */
function readAttribute(attribute: AnyAttribute, out: Float32Array, offset: number): void {
  const { count, itemSize } = attribute;
  for (let i = 0; i < count; i++) {
    const at = offset + i * itemSize;
    out[at] = attribute.getX(i);
    if (itemSize > 1) out[at + 1] = attribute.getY(i);
    if (itemSize > 2) out[at + 2] = attribute.getZ(i);
    if (itemSize > 3) out[at + 3] = attribute.getW(i);
  }
}

/**
 * One geometry of float attributes holding every part, each moved by its transform in the space of the first
 * part's rig (positions by the matrix, normals by its normal matrix).
 */
function mergeIntoFirstRig(parts: readonly SkinnedMesh[], transforms: readonly Matrix4[]): BufferGeometry {
  const first = parts[0]!.geometry;
  const merged = new BufferGeometry();
  let vertices = 0;
  let indices = 0;
  for (const part of parts) {
    vertices += part.geometry.getAttribute('position').count;
    indices += part.geometry.index!.count;
  }

  const point = new Vector3();
  const normalMatrix = new Matrix3();
  for (const name of Object.keys(first.attributes)) {
    const itemSize = first.attributes[name]!.itemSize;
    const data = new Float32Array(vertices * itemSize);
    let vertexOffset = 0;
    for (const [p, part] of parts.entries()) {
      const attribute = part.geometry.attributes[name]!;
      readAttribute(attribute, data, vertexOffset * itemSize);
      const transform = transforms[p]!;
      if (name === 'position' || name === 'normal') {
        normalMatrix.getNormalMatrix(transform);
        for (let i = 0; i < attribute.count; i++) {
          const at = (vertexOffset + i) * 3;
          point.set(data[at]!, data[at + 1]!, data[at + 2]!);
          if (name === 'position') point.applyMatrix4(transform);
          else point.applyMatrix3(normalMatrix).normalize();
          data[at] = point.x;
          data[at + 1] = point.y;
          data[at + 2] = point.z;
        }
      }
      vertexOffset += attribute.count;
    }
    merged.setAttribute(name, new BufferAttribute(data, itemSize));
  }

  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  let at = 0;
  let base = 0;
  for (const part of parts) {
    const source = part.geometry.index!;
    for (let i = 0; i < source.count; i++) index[at++] = base + source.getX(i);
    base += part.geometry.getAttribute('position').count;
  }
  merged.setIndex(new BufferAttribute(index, 1));
  return merged;
}

/**
 * Merges the skinned meshes of one character that share a material and one rig into one `SkinnedMesh`, so a
 * character of nine parts draws in two calls (body and glowing eyes) instead of nine. Parts whose inverse
 * bind matrices differ by one scale and shift (see `rigTransform`) merge too: their vertices are moved into
 * the space of the first part and stored as plain floats. Parts that do not match (another material, another
 * rig, another attribute layout) stay as they are. Returns how many skinned meshes the model has afterwards.
 * Runs once per clone, at load, after `prepareCharacter`.
 */
export function mergeSkinnedParts(model: Object3D): number {
  const parts: SkinnedMesh[] = [];
  model.traverse((object) => {
    if ((object as SkinnedMesh).isSkinnedMesh === true) parts.push(object as SkinnedMesh);
  });

  // A group is its first part, the parts that fit it, and how each of them maps into the first one's space.
  const groups: { parts: SkinnedMesh[]; transforms: Matrix4[] }[] = [];
  for (const part of parts) {
    let placed = false;
    for (const group of groups) {
      const transform = rigTransform(group.parts[0]!, part, new Matrix4());
      if (transform === null) continue;
      group.parts.push(part);
      group.transforms.push(transform);
      placed = true;
      break;
    }
    if (!placed) groups.push({ parts: [part], transforms: [new Matrix4()] });
  }

  for (const group of groups) {
    if (group.parts.length < 2) continue;
    const first = group.parts[0]!;
    const merged = new SkinnedMesh(mergeIntoFirstRig(group.parts, group.transforms), first.material);
    merged.name = `${first.name}+${group.parts.length - 1}`;
    merged.position.copy(first.position);
    merged.quaternion.copy(first.quaternion);
    merged.scale.copy(first.scale);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    first.parent?.add(merged);
    merged.updateMatrixWorld(true);
    merged.bind(first.skeleton, first.bindMatrix);
    for (const part of group.parts) {
      part.removeFromParent();
      part.geometry.dispose();
    }
  }
  return groups.length;
}
