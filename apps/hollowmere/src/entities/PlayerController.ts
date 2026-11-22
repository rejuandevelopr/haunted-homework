import { Box3, Line3, Vector3, type Object3D } from 'three';
import type { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import {
  ACCELERATION,
  EYE_HEIGHT,
  GROUND_FOLLOW,
  LOOK_SENSITIVITY,
  MAX_DELTA,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  TURN_RATE,
  WALK_SPEED,
  clampAxis,
  clampPitch,
  dampFactor,
  stepCount,
  wishDirection,
  type Vec2,
  type WalkBounds,
} from './playerMath';

export { TURN_RATE } from './playerMath';

export interface PlayerOptions {
  /** Static colliders (world space). Without it only the bounds stop the player. */
  readonly bvh?: MeshBVH;
  /** The player center never leaves this rectangle (minus the capsule radius). */
  readonly bounds: WalkBounds;
  /** Height of the floor at (x, z). Default: flat at 0. */
  readonly groundHeight?: (x: number, z: number) => number;
}

/** Floor height when a world gives none: flat at 0. */
const FLAT_GROUND = (): number => 0;

/** Collision passes per sub step. A second pass settles the corner between two walls. */
const COLLISION_PASSES = 2;
/** Pushes shorter than this are ignored. */
const MIN_PUSH = 1e-5;
/** Triangles whose horizontal normal part is below this cannot push the player sideways. */
const MIN_HORIZONTAL_NORMAL = 0.3;

/**
 * First person player: yaw and pitch look, smoothed walking, and a vertical capsule
 * (radius 0.35, height 1.7) that slides along the static collider BVH. No DOM and no
 * allocation per frame: `PlayerInput` feeds it, `update` moves it and the camera.
 *
 * Movement is horizontal. Each frame's move is cut into steps shorter than the
 * radius; after each step the capsule is pushed out of every triangle it overlaps
 * (so it slides along walls) and clamped into the street bounds.
 */
export class PlayerController {
  /** Feet position. The eye is `EYE_HEIGHT` above `feetY`. */
  x: number;
  z: number;
  feetY: number;
  /** Look angles in radians. Yaw 0 looks down -Z. */
  yaw: number;
  pitch: number;
  /** Walking velocity in m/s. */
  vx = 0;
  vz = 0;

  private readonly camera: Object3D;
  private bounds: WalkBounds;
  private bvh: MeshBVH | undefined;
  private groundHeight: (x: number, z: number) => number;

  private forwardInput = 0;
  private strafeInput = 0;
  private turnYawInput = 0;
  private turnPitchInput = 0;
  private pushed = false;

  private readonly wish: Vec2 = { x: 0, z: 0 };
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

  /** Starts where the camera is, looking where it looks (yaw and pitch only). */
  constructor(camera: Object3D, options: PlayerOptions) {
    this.camera = camera;
    this.bounds = options.bounds;
    this.bvh = options.bvh;
    this.groundHeight = options.groundHeight ?? FLAT_GROUND;
    camera.rotation.order = 'YXZ';
    this.yaw = camera.rotation.y;
    this.pitch = clampPitch(camera.rotation.x);
    this.x = clampAxis(camera.position.x, options.bounds.minX, options.bounds.maxX, PLAYER_RADIUS);
    this.z = clampAxis(camera.position.z, options.bounds.minZ, options.bounds.maxZ, PLAYER_RADIUS);
    this.feetY = this.groundHeight(this.x, this.z);
    this.collide();
    this.applyToCamera();
  }

  /**
   * Swaps the colliders, walk bounds and ground height (a new zone) and keeps everything else, including
   * the position. Follow it with `teleport` to place the player inside the new bounds.
   */
  setWorld(options: PlayerOptions): void {
    this.bounds = options.bounds;
    this.bvh = options.bvh;
    this.groundHeight = options.groundHeight ?? FLAT_GROUND;
  }

  /** Move input: `forward` +1 for W, -1 for S, `strafe` +1 for D, -1 for A. */
  setMoveInput(forward: number, strafe: number): void {
    this.forwardInput = forward;
    this.strafeInput = strafe;
  }

  /**
   * Held arrow keys, each -1, 0 or +1: `yaw` +1 turns left (Left Arrow), `pitch` +1 looks up (Up Arrow).
   * `update` turns the view at `TURN_RATE` while they are held.
   */
  setTurnInput(yaw: number, pitch: number): void {
    this.turnYawInput = yaw;
    this.turnPitchInput = pitch;
  }

  /** Turns the view by a mouse movement in pixels. Moving the mouse right turns right. */
  look(deltaX: number, deltaY: number, sensitivity: number = LOOK_SENSITIVITY): void {
    this.yaw -= deltaX * sensitivity;
    this.pitch = clampPitch(this.pitch - deltaY * sensitivity);
  }

  /** Puts the player somewhere (for example a zone restart). Stops all motion. */
  teleport(x: number, z: number, yaw: number = this.yaw, pitch: number = this.pitch): void {
    this.pitch = clampPitch(pitch);
    this.x = clampAxis(x, this.bounds.minX, this.bounds.maxX, PLAYER_RADIUS);
    this.z = clampAxis(z, this.bounds.minZ, this.bounds.maxZ, PLAYER_RADIUS);
    this.feetY = this.groundHeight(this.x, this.z);
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.collide();
    this.applyToCamera();
  }

  /** Advances the player by one frame and writes the camera pose. Allocation free. */
  update(deltaSeconds: number): void {
    const dt = Math.min(deltaSeconds, MAX_DELTA);
    if (!(dt > 0)) return;

    // Arrow keys turn first, so walking follows the new heading.
    if (this.turnYawInput !== 0) this.yaw += this.turnYawInput * TURN_RATE * dt;
    if (this.turnPitchInput !== 0) this.pitch = clampPitch(this.pitch + this.turnPitchInput * TURN_RATE * dt);

    wishDirection(this.yaw, this.forwardInput, this.strafeInput, this.wish);
    const follow = dampFactor(ACCELERATION, dt);
    this.vx += (this.wish.x * WALK_SPEED - this.vx) * follow;
    this.vz += (this.wish.z * WALK_SPEED - this.vz) * follow;

    const distance = Math.hypot(this.vx, this.vz) * dt;
    if (distance > 1e-6) {
      const steps = stepCount(distance);
      const stepX = (this.vx * dt) / steps;
      const stepZ = (this.vz * dt) / steps;
      for (let i = 0; i < steps; i += 1) {
        this.x += stepX;
        this.z += stepZ;
        this.collide();
      }
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    const target = this.groundHeight(this.x, this.z);
    const diff = target - this.feetY;
    this.feetY = Math.abs(diff) < 1e-4 ? target : this.feetY + diff * dampFactor(GROUND_FOLLOW, dt);

    this.applyToCamera();
  }

  private applyToCamera(): void {
    this.camera.position.set(this.x, this.feetY + EYE_HEIGHT, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** Clamps into the street bounds, then slides out of any collider the capsule overlaps. */
  private collide(): void {
    const { bounds } = this;
    this.x = clampAxis(this.x, bounds.minX, bounds.maxX, PLAYER_RADIUS);
    this.z = clampAxis(this.z, bounds.minZ, bounds.maxZ, PLAYER_RADIUS);
    const { bvh } = this;
    if (!bvh) return;

    const { segment, queryBox } = this;
    segment.start.set(this.x, this.feetY + PLAYER_RADIUS, this.z);
    segment.end.set(this.x, this.feetY + PLAYER_HEIGHT - PLAYER_RADIUS, this.z);
    for (let pass = 0; pass < COLLISION_PASSES; pass += 1) {
      queryBox.min.copy(segment.start).addScalar(-PLAYER_RADIUS);
      queryBox.max.copy(segment.end).addScalar(PLAYER_RADIUS);
      this.pushed = false;
      bvh.shapecast(this.shapecast);
      if (!this.pushed) break;
    }
    this.x = clampAxis(segment.start.x, bounds.minX, bounds.maxX, PLAYER_RADIUS);
    this.z = clampAxis(segment.start.z, bounds.minZ, bounds.maxZ, PLAYER_RADIUS);
  }

  /** Moves the capsule segment horizontally out of one triangle, if they overlap. */
  private pushOut(triangle: ExtendedTriangle): void {
    const { segment, triPoint, capPoint } = this;
    const distance = triangle.closestPointToSegment(segment, triPoint, capPoint);
    if (distance >= PLAYER_RADIUS) return;

    const dx = capPoint.x - triPoint.x;
    const dz = capPoint.z - triPoint.z;
    const length = Math.hypot(dx, dz);
    let pushX: number;
    let pushZ: number;

    if (length > MIN_PUSH) {
      // Horizontal gap needed so the 3D distance to the closest point is the radius.
      const dy = capPoint.y - triPoint.y;
      const reach = Math.sqrt(Math.max(0, PLAYER_RADIUS * PLAYER_RADIUS - dy * dy));
      const push = reach - length;
      if (push <= MIN_PUSH) return;
      pushX = (dx / length) * push;
      pushZ = (dz / length) * push;
    } else {
      // The capsule axis touches the triangle: leave along its horizontal normal, to the side the player is on.
      const { normal } = this;
      triangle.getNormal(normal);
      const horizontal = Math.hypot(normal.x, normal.z);
      if (horizontal < MIN_HORIZONTAL_NORMAL) return;
      const side =
        (segment.start.x - triangle.a.x) * normal.x +
        (segment.start.y - triangle.a.y) * normal.y +
        (segment.start.z - triangle.a.z) * normal.z;
      const push = (PLAYER_RADIUS - Math.abs(side)) / horizontal;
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
