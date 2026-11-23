import type { Object3D } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { CapsuleBody } from './CapsuleBody';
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
  clampPitch,
  dampFactor,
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

/**
 * First person player: yaw and pitch look, smoothed walking, and a vertical capsule
 * (radius 0.35, height 1.7) that slides along the static collider BVH. No DOM and no
 * allocation per frame: `PlayerInput` feeds it, `update` moves it and the camera.
 *
 * Movement is horizontal. The capsule collision lives in `CapsuleBody`, shared with the skeletons.
 */
export class PlayerController {
  /** Look angles in radians. Yaw 0 looks down -Z. */
  yaw: number;
  pitch: number;
  /** Walking velocity in m/s. */
  vx = 0;
  vz = 0;

  private readonly camera: Object3D;
  private readonly body: CapsuleBody;
  private groundHeight: (x: number, z: number) => number;

  private forwardInput = 0;
  private strafeInput = 0;
  private turnYawInput = 0;
  private turnPitchInput = 0;

  private readonly wish: Vec2 = { x: 0, z: 0 };

  /** Starts where the camera is, looking where it looks (yaw and pitch only). */
  constructor(camera: Object3D, options: PlayerOptions) {
    this.camera = camera;
    this.body = new CapsuleBody(PLAYER_RADIUS, PLAYER_HEIGHT, options);
    this.groundHeight = options.groundHeight ?? FLAT_GROUND;
    camera.rotation.order = 'YXZ';
    this.yaw = camera.rotation.y;
    this.pitch = clampPitch(camera.rotation.x);
    this.body.place(camera.position.x, camera.position.z);
    this.body.feetY = this.groundHeight(this.body.x, this.body.z);
    this.body.collide();
    this.applyToCamera();
  }

  /** Feet position. The eye is `EYE_HEIGHT` above `feetY`. */
  get x(): number {
    return this.body.x;
  }
  set x(value: number) {
    this.body.x = value;
  }
  get z(): number {
    return this.body.z;
  }
  set z(value: number) {
    this.body.z = value;
  }
  get feetY(): number {
    return this.body.feetY;
  }
  set feetY(value: number) {
    this.body.feetY = value;
  }

  /**
   * Swaps the colliders, walk bounds and ground height (a new zone) and keeps everything else, including
   * the position. Follow it with `teleport` to place the player inside the new bounds.
   */
  setWorld(options: PlayerOptions): void {
    this.body.setWorld(options);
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
    this.body.place(x, z);
    this.body.feetY = this.groundHeight(this.body.x, this.body.z);
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.body.collide();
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

    const distance = Math.sqrt(this.vx * this.vx + this.vz * this.vz) * dt;
    if (distance > 1e-6) {
      this.body.moveBy(this.vx * dt, this.vz * dt);
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    const { body } = this;
    const target = this.groundHeight(body.x, body.z);
    const diff = target - body.feetY;
    body.feetY = Math.abs(diff) < 1e-4 ? target : body.feetY + diff * dampFactor(GROUND_FOLLOW, dt);

    this.applyToCamera();
  }

  private applyToCamera(): void {
    const { body } = this;
    this.camera.position.set(body.x, body.feetY + EYE_HEIGHT, body.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
