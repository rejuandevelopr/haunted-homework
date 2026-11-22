// Bone heaps (requirements 10.6, 10.9 and 10.15): the pile of bones a collapsed skeleton leaves. One
// InstancedMesh of 24 pieces (4 skeletons times 6 pieces), one draw call whatever the number of piles. The
// bones are code made: a short shaft with a knob at each end, in the toon material with the character rim,
// so they read like the skeleton's own bones. Cartoon only, no gore.
//
// `set` and `hide` write matrices into preallocated temps and allocate nothing, so the pool can call
// them every frame. `commit` uploads the matrices once per frame when something changed.
import {
  CylinderGeometry,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  DynamicDrawUsage,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paletteColor } from '../render/palette';
import { getToonMaterial } from '../render/toonMaterials';

/** Bones in one pile. */
export const PIECES_PER_PILE = 6;
/** Piles the mesh holds: the skeleton pool's actors (4 in the SHOULD tier). */
export const BONE_HEAP_ACTORS = 4;
/** Instances of the mesh. */
export const BONE_HEAP_CAPACITY = PIECES_PER_PILE * BONE_HEAP_ACTORS;

/** Length of one bone, shaft and knobs, in meters before the per piece scale. */
const BONE_LENGTH = 0.55;
const SHAFT_RADIUS = 0.05;
const KNOB_RADIUS = 0.08;
/** Height of a bone's center above the floor when it lies still. */
const REST_HEIGHT = 0.06;
/** The most a falling piece starts above its rest, in meters (times `lift`). */
const FALL_STAGGER = 0.5;

/** One bone: a shaft along X with a knob at each end. */
function boneGeometry(): BufferGeometry {
  const shaft = new CylinderGeometry(SHAFT_RADIUS, SHAFT_RADIUS, BONE_LENGTH, 5, 1);
  shaft.rotateZ(Math.PI / 2);
  const left = new SphereGeometry(KNOB_RADIUS, 6, 4);
  left.translate(-BONE_LENGTH / 2, 0, 0.025);
  const right = new SphereGeometry(KNOB_RADIUS, 6, 4);
  right.translate(BONE_LENGTH / 2, 0, -0.025);
  const merged = mergeGeometries([shaft, left, right], false);
  shaft.dispose();
  left.dispose();
  right.dispose();
  if (merged === null) throw new Error('The bone parts do not merge.');
  return merged;
}

export class BoneHeaps {
  /** Add this to the scene. It has no shadow casting and is never culled (the pool keeps its own bounds). */
  readonly mesh: InstancedMesh;

  private readonly shown = new Uint8Array(BONE_HEAP_ACTORS);
  private dirty = false;
  private forced = false;

  // The scatter of the six pieces of every pile, fixed so a pile looks the same each time.
  private readonly offsetX = new Float32Array(PIECES_PER_PILE);
  private readonly offsetZ = new Float32Array(PIECES_PER_PILE);
  private readonly yaw = new Float32Array(PIECES_PER_PILE);
  private readonly tilt = new Float32Array(PIECES_PER_PILE);
  private readonly size = new Float32Array(PIECES_PER_PILE);
  private readonly fall = new Float32Array(PIECES_PER_PILE);

  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly euler = new Euler();

  constructor() {
    const material = getToonMaterial(new MeshBasicMaterial({ color: paletteColor('bone') }), null, { character: true });
    this.mesh = new InstancedMesh(boneGeometry(), material, BONE_HEAP_CAPACITY);
    this.mesh.name = 'bone-heaps';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    for (let k = 0; k < PIECES_PER_PILE; k++) {
      const angle = k * ((Math.PI * 2) / PIECES_PER_PILE) + 0.4;
      const radius = 0.12 + 0.09 * (k % 3);
      this.offsetX[k] = Math.cos(angle) * radius;
      this.offsetZ[k] = Math.sin(angle) * radius;
      this.yaw[k] = k * 1.9;
      this.tilt[k] = 0.25 * ((k % 3) - 1);
      this.size[k] = 0.75 + 0.1 * (k % 4);
      this.fall[k] = 0.5 + 0.5 * (k / (PIECES_PER_PILE - 1));
    }
    for (let actor = 0; actor < BONE_HEAP_ACTORS; actor++) this.writeHidden(actor);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }

  /** True while the pile of `actor` is drawn. */
  isShown(actor: number): boolean {
    return this.shown[actor] === 1;
  }

  /**
   * Lays the pile of `actor` at the feet position (x, y, z). `lift` is how high the pieces still are above
   * the floor in meters (they fall from there with a small stagger), and `scale` (0 to 1) shrinks the pile
   * while it goes back together. Allocation free.
   */
  set(actor: number, x: number, y: number, z: number, lift: number, scale: number): void {
    const base = actor * PIECES_PER_PILE;
    const { matrix, position, quaternion, euler, mesh } = this;
    for (let k = 0; k < PIECES_PER_PILE; k++) {
      const s = this.size[k]! * scale;
      position.set(
        x + this.offsetX[k]! * (0.4 + 0.6 * scale),
        y + REST_HEIGHT + lift * (1 + FALL_STAGGER * this.fall[k]!),
        z + this.offsetZ[k]! * (0.4 + 0.6 * scale),
      );
      quaternion.setFromEuler(euler.set(0, this.yaw[k]! + lift * 3 * this.fall[k]!, this.tilt[k]! + lift * 2));
      this.scale.set(s, s, s);
      mesh.setMatrixAt(base + k, matrix.compose(position, quaternion, this.scale));
    }
    this.shown[actor] = 1;
    this.dirty = true;
    mesh.visible = true;
  }

  /** Takes the pile of `actor` away. Cheap when it is already hidden. */
  hide(actor: number): void {
    if (this.shown[actor] === 0) return;
    this.writeHidden(actor);
    this.dirty = true;
    this.mesh.visible = this.forced || this.anyShown();
  }

  /**
   * Draws the mesh even with no pile, so a shader compile pass sees it (`true`), then goes back to drawing
   * only while a pile is shown (`false`). The mesh draws nothing, and costs no draw call, while hidden.
   */
  forceVisible(forced: boolean): void {
    this.forced = forced;
    this.mesh.visible = forced || this.anyShown();
  }

  /** Takes every pile away. */
  hideAll(): void {
    for (let actor = 0; actor < BONE_HEAP_ACTORS; actor++) this.hide(actor);
  }

  /** Uploads the matrices when any pile changed since the last call. */
  commit(): void {
    if (!this.dirty) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }

  private anyShown(): boolean {
    for (let actor = 0; actor < BONE_HEAP_ACTORS; actor++) if (this.shown[actor] === 1) return true;
    return false;
  }

  private writeHidden(actor: number): void {
    const base = actor * PIECES_PER_PILE;
    this.scale.set(0, 0, 0);
    this.position.set(0, -10, 0);
    this.quaternion.identity();
    this.matrix.compose(this.position, this.quaternion, this.scale);
    for (let k = 0; k < PIECES_PER_PILE; k++) this.mesh.setMatrixAt(base + k, this.matrix);
    this.shown[actor] = 0;
  }
}
