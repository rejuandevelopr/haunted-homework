import { Box3, Line3, Vector3 } from 'three';
import type { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { clampAxis, stepCount, type WalkBounds } from './playerMath';

export interface CapsuleWorld {
  /** Static colliders (world space). Without it only the bounds stop the body. */
  readonly bvh?: MeshBVH;
  /** The body center never leaves this rectangle (minus the radius). */
  readonly bounds: WalkBounds;
}

/** Collision passes per sub step. A second pass settles the corner between two walls. */
const COLLISION_PASSES = 2;
/** Pushes shorter than this are ignored. */
const MIN_PUSH = 1e-5;
/** Triangles whose horizontal normal part is below this cannot push the body sideways. */
const MIN_HORIZONTAL_NORMAL = 0.3;

/**
 * A vertical capsule (feet at `feetY`, given radius and height) that slides along the static
 * collider BVH and stays inside the walk bounds. It is the collision of the player and of the
 * skeletons. No DOM and no allocation after construction.
 *
 * Moves are cut into steps shorter than `MAX_STEP`; after each step the capsule is pushed out of
 * every triangle it overlaps (so it slides along walls) and clamped into the bounds. `moveBy` is
 * used for walking and for knockback alike.
 */
export class CapsuleBody {
  /** Feet position. */
  x = 0;
  z = 0;
  feetY = 0;
  readonly radius: number;
  readonly height: number;

  private bounds: WalkBounds;
  private bvh: MeshBVH | undefined;
  private pushed = false;

  private readonly segment = new Line3();
  private readonly queryBox = new Box3();
  private readonly triPoint = new Vector3();
  private readonly capPoint = new Vector3();
  private readonly normal = new Vector3();
  private readonly shapecast = {
    intersectsBounds: (box: Box3): boolean => box.intersectsBox(this.queryBox),
    intersectsTriangle: (triangle: ExtendedTriangle): boolean => {
      this.pushOut(triangle);
      return false;
    },
  };

  constructor(radius: number, height: number, world: CapsuleWorld) {
    this.radius = radius;
    this.height = height;
    this.bounds = world.bounds;
    this.bvh = world.bvh;
  }

  /** Swaps the colliders and walk bounds (a new zone). Keeps the position. */
  setWorld(world: CapsuleWorld): void {
    this.bounds = world.bounds;
    this.bvh = world.bvh;
  }

  /** The current walk bounds. */
  get walkBounds(): WalkBounds {
    return this.bounds;
  }

  /** Puts the feet at (x, z), clamped into the bounds. Follow it with `collide` once `feetY` is set. */
  place(x: number, z: number): void {
    this.x = clampAxis(x, this.bounds.minX, this.bounds.maxX, this.radius);
    this.z = clampAxis(z, this.bounds.minZ, this.bounds.maxZ, this.radius);
  }

  /** Moves by (dx, dz) in sub steps, sliding along colliders. Allocation free. */
  moveBy(dx: number, dz: number): void {
    // `Math.sqrt`, not `Math.hypot`: hypot is a builtin call that boxes its result on every call.
    const distance = Math.sqrt(dx * dx + dz * dz);
    if (!(distance > 0)) return;
    const steps = stepCount(distance);
    const stepX = dx / steps;
    const stepZ = dz / steps;
    for (let i = 0; i < steps; i += 1) {
      this.x += stepX;
      this.z += stepZ;
      this.collide();
    }
  }

  /** Clamps into the bounds, then slides out of any collider the capsule overlaps. */
  collide(): void {
    const { bounds, radius } = this;
    this.x = clampAxis(this.x, bounds.minX, bounds.maxX, radius);
    this.z = clampAxis(this.z, bounds.minZ, bounds.maxZ, radius);
    const { bvh } = this;
    if (!bvh) return;

    const { segment, queryBox } = this;
    segment.start.set(this.x, this.feetY + radius, this.z);
    segment.end.set(this.x, this.feetY + this.height - radius, this.z);
    for (let pass = 0; pass < COLLISION_PASSES; pass += 1) {
      queryBox.min.copy(segment.start).addScalar(-radius);
      queryBox.max.copy(segment.end).addScalar(radius);
      this.pushed = false;
      bvh.shapecast(this.shapecast);
      if (!this.pushed) break;
    }
    this.x = clampAxis(segment.start.x, bounds.minX, bounds.maxX, radius);
    this.z = clampAxis(segment.start.z, bounds.minZ, bounds.maxZ, radius);
  }

  /** Moves the capsule segment horizontally out of one triangle, if they overlap. */
  private pushOut(triangle: ExtendedTriangle): void {
    const { segment, triPoint, capPoint, radius } = this;
    const distance = triangle.closestPointToSegment(segment, triPoint, capPoint);
    if (distance >= radius) return;

    const dx = capPoint.x - triPoint.x;
    const dz = capPoint.z - triPoint.z;
    const length = Math.sqrt(dx * dx + dz * dz);
    let pushX: number;
    let pushZ: number;

    if (length > MIN_PUSH) {
      // Horizontal gap needed so the 3D distance to the closest point is the radius.
      const dy = capPoint.y - triPoint.y;
      const reach = Math.sqrt(Math.max(0, radius * radius - dy * dy));
      const push = reach - length;
      if (push <= MIN_PUSH) return;
      pushX = (dx / length) * push;
      pushZ = (dz / length) * push;
    } else {
      // The capsule axis touches the triangle: leave along its horizontal normal, to the side the body is on.
      const { normal } = this;
      triangle.getNormal(normal);
      const horizontal = Math.sqrt(normal.x * normal.x + normal.z * normal.z);
      if (horizontal < MIN_HORIZONTAL_NORMAL) return;
      const side =
        (segment.start.x - triangle.a.x) * normal.x +
        (segment.start.y - triangle.a.y) * normal.y +
        (segment.start.z - triangle.a.z) * normal.z;
      const push = (radius - Math.abs(side)) / horizontal;
      if (push <= MIN_PUSH) return;
      const sign = side >= 0 ? 1 : -1;
      pushX = (sign * normal.x * push) / horizontal;
      pushZ = (sign * normal.z * push) / horizontal;
    }

    segment.start.x += pushX;
    segment.start.z += pushZ;
    segment.end.x += pushX;
    segment.end.z += pushZ;
    this.pushed = true;
  }
}
