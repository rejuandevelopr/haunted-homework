// The Pumpkin Warden's seeds (design 5.9, requirements 16.6 and 16.8): one InstancedMesh of 12, so any number of
// seeds is one draw call (and none while no seed flies). A volley throws `SEED_COUNT` seeds from the warden's mouth,
// fanned `SEED_SPREAD` apart, straight at where the player stands at the moment of the throw (no homing, so a step
// sideways dodges them). A seed is a sphere of `SEED_RADIUS`. It expires after `SEED_LIFETIME_SECONDS`, or when it
// touches a collider, and it is used up when it touches the player. The caller takes `SEED_WAX` from the candle for
// every hit `contact` reports (`rules/candle.damage(candle, SEED_WAX * hits, 'seed', ...)`).
//
// The mesh lives in the overlay scene (no ink edge lines): each seed carries its own ink rim, a larger inside out
// ellipsoid behind the pumpkin colored one, in one geometry with vertex colors, like the daze stars.
//
// `release`, `setColliders` and `clear` run on events. `update` and `contact` run every frame and allocate nothing.
import {
  DynamicDrawUsage,
  Euler,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Sphere,
  SphereGeometry,
  Vector3,
  type Box3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { paletteColor } from '../render/palette';
import {
  SEED_CAPACITY,
  SEED_COUNT,
  SEED_LIFETIME_SECONDS,
  SEED_RADIUS,
  SEED_SPEED,
  seedTurn,
} from '../rules/boss';
import { EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_RADIUS } from './playerMath';

/** How high on the player a seed is aimed, below the eye: the chest. */
export const SEED_AIM_BELOW_EYE = 0.4;
/** A seed below this height has fallen out of the world. */
const FLOOR_LIMIT = -1;
/** The seed is drawn this many times its hit radius long, wide and tall (a flat oval with a pointed look). */
const LOOK = [1.15, 0.7, 1.7] as const;
/** The ink rim is this much larger than the seed. */
const RIM = 1.28;
/** How fast a seed tumbles, in radians per second. */
const TUMBLE = 7;

/** An ellipsoid of the seed shape, painted with one palette color. */
function ovalGeometry(scale: number, token: 'pumpkin' | 'ink', inside: boolean): BufferGeometry {
  const geometry = new SphereGeometry(1, 10, 6);
  geometry.scale(LOOK[0] * scale, LOOK[1] * scale, LOOK[2] * scale);
  // Inside out: seen from outside only the far half shows, so the rim stays behind the seed.
  if (inside) geometry.scale(-1, 1, 1);
  const color = paletteColor(token);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

function seedGeometry(): BufferGeometry {
  const fill = ovalGeometry(1, 'pumpkin', false);
  const rim = ovalGeometry(RIM, 'ink', true);
  const merged = mergeGeometries([rim, fill], false);
  fill.dispose();
  rim.dispose();
  if (merged === null) throw new Error('The seed parts do not merge.');
  return merged;
}

export class Seeds {
  /** Add this to the overlay scene. It draws nothing while no seed flies. */
  readonly mesh: InstancedMesh;

  private readonly viewer: Object3D;
  private bvh: MeshBVH | undefined;
  private alive = 0;
  private forced = false;
  private dirty = false;

  private readonly x = new Float32Array(SEED_CAPACITY);
  private readonly y = new Float32Array(SEED_CAPACITY);
  private readonly z = new Float32Array(SEED_CAPACITY);
  private readonly vx = new Float32Array(SEED_CAPACITY);
  private readonly vy = new Float32Array(SEED_CAPACITY);
  private readonly vz = new Float32Array(SEED_CAPACITY);
  private readonly yaw = new Float32Array(SEED_CAPACITY);
  private readonly age = new Float32Array(SEED_CAPACITY);
  private readonly live = new Uint8Array(SEED_CAPACITY);

  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3(SEED_RADIUS, SEED_RADIUS, SEED_RADIUS);
  private readonly noScale = new Vector3(0, 0, 0);
  private readonly quaternion = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly sphere = new Sphere(new Vector3(), SEED_RADIUS);
  private readonly callbacks = {
    intersectsBounds: (box: Box3): boolean => box.intersectsSphere(this.sphere),
    intersectsTriangle: (triangle: ExtendedTriangle): boolean => triangle.intersectsSphere(this.sphere),
  };

  /** @param viewer The player's camera: its position is the player's eye, and where the seeds are aimed. */
  constructor(viewer: Object3D) {
    this.viewer = viewer;
    const material = new MeshBasicMaterial({ name: 'warden-seeds', vertexColors: true, fog: false });
    this.mesh = new InstancedMesh(seedGeometry(), material, SEED_CAPACITY);
    this.mesh.name = 'warden-seeds';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < SEED_CAPACITY; i++) this.writeHidden(i);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }

  /** Seeds in the air now. */
  get activeCount(): number {
    return this.alive;
  }

  /** The static colliders of the zone: a seed that touches one is gone. Undefined for none. */
  setColliders(bvh: MeshBVH | undefined): void {
    this.bvh = bvh;
  }

  /**
   * Throws `count` seeds from (ox, oy, oz) at the player's chest, `SEED_SPREAD` apart round the aim. Returns how
   * many were thrown (fewer when all 12 slots are in use). Event time.
   */
  release(ox: number, oy: number, oz: number, count: number = SEED_COUNT): number {
    const eye = this.viewer.position;
    const tx = eye.x - ox;
    const ty = eye.y - SEED_AIM_BELOW_EYE - oy;
    const tz = eye.z - oz;
    const flat = Math.hypot(tx, tz);
    const aim = flat > 1e-6 ? Math.atan2(tx, tz) : 0;
    const total = Math.hypot(flat, ty) || 1;
    // The same slope for every seed of the volley: the fan is sideways.
    const rise = (ty / total) * SEED_SPEED;
    const run = (flat / total) * SEED_SPEED;
    let thrown = 0;
    for (let k = 0; k < count; k++) {
      const slot = this.freeSlot();
      if (slot < 0) break;
      const heading = aim + seedTurn(k, count);
      this.x[slot] = ox;
      this.y[slot] = oy;
      this.z[slot] = oz;
      this.vx[slot] = Math.sin(heading) * run;
      this.vy[slot] = rise;
      this.vz[slot] = Math.cos(heading) * run;
      this.yaw[slot] = heading;
      this.age[slot] = 0;
      this.live[slot] = 1;
      this.alive += 1;
      this.write(slot);
      thrown += 1;
    }
    if (thrown > 0) {
      this.dirty = true;
      this.mesh.visible = true;
    }
    return thrown;
  }

  /** Flies every seed for `simDt` sim seconds, and removes the ones that expired or touched a collider. Allocation free. */
  update(simDt: number): void {
    if (this.alive === 0) return;
    if (simDt > 0) {
      for (let i = 0; i < SEED_CAPACITY; i++) {
        if (this.live[i] === 0) continue;
        const age = this.age[i]! + simDt;
        this.age[i] = age;
        if (age >= SEED_LIFETIME_SECONDS) {
          this.kill(i);
          continue;
        }
        const x = this.x[i]! + this.vx[i]! * simDt;
        const y = this.y[i]! + this.vy[i]! * simDt;
        const z = this.z[i]! + this.vz[i]! * simDt;
        this.x[i] = x;
        this.y[i] = y;
        this.z[i] = z;
        if (y < FLOOR_LIMIT || this.touchesCollider(x, y, z)) {
          this.kill(i);
          continue;
        }
        this.write(i);
      }
      this.dirty = true;
    }
    this.commit();
  }

  /**
   * Counts the seeds that touch the player (a vertical capsule at the eye), and uses them up (requirement 16.8:
   * `SEED_WAX` from the candle for each). Allocation free.
   */
  contact(): number {
    if (this.alive === 0) return 0;
    const eye = this.viewer.position;
    const feet = eye.y - EYE_HEIGHT;
    const low = feet + PLAYER_RADIUS;
    const high = feet + PLAYER_HEIGHT - PLAYER_RADIUS;
    const reach = PLAYER_RADIUS + SEED_RADIUS;
    let hits = 0;
    for (let i = 0; i < SEED_CAPACITY; i++) {
      if (this.live[i] === 0) continue;
      const dx = this.x[i]! - eye.x;
      const dz = this.z[i]! - eye.z;
      const y = this.y[i]!;
      const dy = y < low ? y - low : y > high ? y - high : 0;
      if (dx * dx + dy * dy + dz * dz >= reach * reach) continue;
      this.kill(i);
      hits += 1;
    }
    if (hits > 0) this.commit();
    return hits;
  }

  /** Takes every seed away (zone change, restart, the warden is defeated). */
  clear(): void {
    for (let i = 0; i < SEED_CAPACITY; i++) if (this.live[i] === 1) this.kill(i);
    this.commit();
  }

  /** Draws the mesh even with no seed, so a shader compile pass sees it (`true`), then back to drawing only seeds. */
  forceVisible(forced: boolean): void {
    this.forced = forced;
    this.mesh.visible = forced || this.alive > 0;
  }

  /** World position of seed `slot` (for tests and dev tools): [x, y, z] in `out`. */
  positionOf(slot: number, out: Vector3): Vector3 {
    return out.set(this.x[slot]!, this.y[slot]!, this.z[slot]!);
  }

  /** True while slot `slot` holds a flying seed. */
  isAlive(slot: number): boolean {
    return this.live[slot] === 1;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }

  private freeSlot(): number {
    for (let i = 0; i < SEED_CAPACITY; i++) if (this.live[i] === 0) return i;
    return -1;
  }

  private touchesCollider(x: number, y: number, z: number): boolean {
    if (this.bvh === undefined) return false;
    this.sphere.center.set(x, y, z);
    return this.bvh.shapecast(this.callbacks);
  }

  private kill(i: number): void {
    this.live[i] = 0;
    this.alive -= 1;
    this.writeHidden(i);
    this.dirty = true;
  }

  private commit(): void {
    if (this.dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.dirty = false;
    }
    this.mesh.visible = this.forced || this.alive > 0;
  }

  /** Lays seed `i` where it is, turned along its flight and tumbling. */
  private write(i: number): void {
    this.position.set(this.x[i]!, this.y[i]!, this.z[i]!);
    this.quaternion.setFromEuler(this.euler.set(this.age[i]! * TUMBLE, this.yaw[i]!, 0));
    this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));
  }

  private writeHidden(i: number): void {
    this.position.set(0, -10, 0);
    this.quaternion.identity();
    this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.noScale));
  }
}
