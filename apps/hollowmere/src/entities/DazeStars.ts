// Daze stars (requirements 10.6 and 10.15): three flat cartoon stars circling above the head of a dazed
// skeleton. One InstancedMesh of 12 (4 skeletons times 3 stars) in the overlay scene, so they get no ink edge
// pass: each star carries its own ink rim as a larger dark star behind the candle colored one, in one
// geometry with vertex colors. Stars face the camera.
//
// `set` and `hide` allocate nothing, so the pool can call them every frame. `commit` uploads once per frame.
import {
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paletteColor } from '../render/palette';

/** Stars around one dazed head. */
export const STARS_PER_SKELETON = 3;
/** Skeletons the mesh holds: the pool's actors (4 in the SHOULD tier). */
export const DAZE_STAR_ACTORS = 4;
/** Instances of the mesh. */
export const DAZE_STAR_CAPACITY = STARS_PER_SKELETON * DAZE_STAR_ACTORS;

/** Radius of the ring the stars circle on, in meters. */
export const STAR_RING_RADIUS = 0.36;
/** Size of one star (outer radius), in meters. Large enough to read from the far end of the street. */
export const STAR_SIZE = 0.2;
/** How fast the ring turns, in radians per second. */
export const STAR_SPIN = 3.2;

/** A five point star in the XY plane with outer radius `outer`. */
function starShape(outer: number, inner: number): Shape {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

/** Paints every vertex of a geometry with one palette color. */
function paint(geometry: BufferGeometry, token: 'ink' | 'candle'): BufferGeometry {
  const color = paletteColor(token);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** The ink star first, a little larger and a little behind, then the candle colored star in front of it. */
function starGeometry(): BufferGeometry {
  const ink = paint(new ShapeGeometry(starShape(1.35, 0.62)), 'ink');
  ink.translate(0, 0, -0.01);
  const fill = paint(new ShapeGeometry(starShape(1, 0.45)), 'candle');
  const merged = mergeGeometries([ink, fill], false);
  ink.dispose();
  fill.dispose();
  if (merged === null) throw new Error('The star parts do not merge.');
  return merged;
}

const AXIS_Z = new Vector3(0, 0, 1);

export class DazeStars {
  /** Add this to the overlay scene. */
  readonly mesh: InstancedMesh;

  private readonly shown = new Uint8Array(DAZE_STAR_ACTORS);
  private dirty = false;
  private forced = false;

  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly twist = new Quaternion();

  constructor() {
    const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false });
    this.mesh = new InstancedMesh(starGeometry(), material, DAZE_STAR_CAPACITY);
    this.mesh.name = 'daze-stars';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let actor = 0; actor < DAZE_STAR_ACTORS; actor++) this.writeHidden(actor);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }

  /** True while the stars of `actor` are drawn. */
  isShown(actor: number): boolean {
    return this.shown[actor] === 1;
  }

  /**
   * Puts the three stars of `actor` on a ring around (x, y, z), turned to where `time` seconds of spin put
   * them, facing the camera whose rotation is `cameraQuaternion`. Allocation free.
   */
  set(actor: number, x: number, y: number, z: number, time: number, cameraQuaternion: Quaternion): void {
    const base = actor * STARS_PER_SKELETON;
    const { matrix, position, scale, quaternion, twist, mesh } = this;
    scale.set(STAR_SIZE, STAR_SIZE, STAR_SIZE);
    for (let i = 0; i < STARS_PER_SKELETON; i++) {
      const angle = time * STAR_SPIN + (i * Math.PI * 2) / STARS_PER_SKELETON;
      // The ring is tilted a little by lifting the far side, so it reads as a ring from the front.
      position.set(x + Math.cos(angle) * STAR_RING_RADIUS, y + Math.sin(angle) * 0.06, z + Math.sin(angle) * STAR_RING_RADIUS);
      twist.setFromAxisAngle(AXIS_Z, time * 2 + i);
      quaternion.copy(cameraQuaternion).multiply(twist);
      mesh.setMatrixAt(base + i, matrix.compose(position, quaternion, scale));
    }
    this.shown[actor] = 1;
    this.dirty = true;
    mesh.visible = true;
  }

  /** Takes the stars of `actor` away. Cheap when they are already hidden. */
  hide(actor: number): void {
    if (this.shown[actor] === 0) return;
    this.writeHidden(actor);
    this.dirty = true;
    this.mesh.visible = this.forced || this.anyShown();
  }

  /**
   * Draws the mesh even with no star, so a shader compile pass sees it (`true`), then goes back to drawing
   * only while a star is shown (`false`). The mesh costs no draw call while hidden.
   */
  forceVisible(forced: boolean): void {
    this.forced = forced;
    this.mesh.visible = forced || this.anyShown();
  }

  /** Takes every star away. */
  hideAll(): void {
    for (let actor = 0; actor < DAZE_STAR_ACTORS; actor++) this.hide(actor);
  }

  /** Uploads the matrices when any star changed since the last call. */
  commit(): void {
    if (!this.dirty) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }

  private anyShown(): boolean {
    for (let actor = 0; actor < DAZE_STAR_ACTORS; actor++) if (this.shown[actor] === 1) return true;
    return false;
  }

  private writeHidden(actor: number): void {
    const base = actor * STARS_PER_SKELETON;
    this.scale.set(0, 0, 0);
    this.position.set(0, -10, 0);
    this.quaternion.identity();
    this.matrix.compose(this.position, this.quaternion, this.scale);
    for (let i = 0; i < STARS_PER_SKELETON; i++) this.mesh.setMatrixAt(base + i, this.matrix);
    this.shown[actor] = 0;
  }
}
