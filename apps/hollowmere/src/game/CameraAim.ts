// The shot against the world (design 5.1, requirements 5.2, 5.3 and 5.7): the camera forward ray,
// the distance to the first wall or prop from the zone's collider BVH, and the pure hitscan rules
// over the target set. Shots are events, not frames, so these run only on a click or key press.
import { DoubleSide, Ray, Vector3, type Camera } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { firstHit, nthFromLeft, type TargetSet } from '../rules/hitscan';
import type { GameAim } from './Game';

/** Longest shot in meters. Farther walls count as no wall (the level is far smaller). */
export const MAX_SHOT_DISTANCE = 120;

export class CameraAim implements GameAim {
  /** Distance to the wall the last shot met, or `Infinity` when it met none. */
  lastWallDistance = Infinity;

  private readonly ray = new Ray();
  private readonly point = new Vector3();

  /** `bvh` holds the zone's colliders in world space, or null for a level without colliders. */
  constructor(
    private readonly camera: Camera,
    private bvh: MeshBVH | null,
  ) {}

  /** Swaps the colliders when a zone changes. */
  setColliders(bvh: MeshBVH | null): void {
    this.bvh = bvh;
  }

  /** Distance along the camera forward ray to the first collider, or `Infinity`. */
  wallDistance(): number {
    this.updateRay();
    return this.castWall();
  }

  firstHit(targets: TargetSet): number {
    this.updateRay();
    const wall = this.castWall();
    const { origin, direction } = this.ray;
    return firstHit(targets, origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, wall);
  }

  /**
   * Projects every target to the screen (writes `screenX` and `onScreen`), then picks the Nth answer
   * target from the left. A target counts as on screen when its center is inside the view and in
   * front of the camera.
   */
  nthFromLeft(targets: TargetSet, n: number): number {
    const camera = this.camera;
    camera.updateMatrixWorld();
    const point = this.point;
    const count = targets.count;
    for (let i = 0; i < count; i += 1) {
      point.set(targets.x[i]!, targets.y[i]!, targets.z[i]!).project(camera);
      const visible = point.z > -1 && point.z < 1 && point.x >= -1 && point.x <= 1 && point.y >= -1 && point.y <= 1;
      targets.screenX[i] = point.x;
      targets.onScreen[i] = visible ? 1 : 0;
    }
    return nthFromLeft(targets, n);
  }

  private updateRay(): void {
    const camera = this.camera;
    camera.updateMatrixWorld();
    this.ray.origin.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.ray.direction);
  }

  private castWall(): number {
    const hit = this.bvh?.raycastFirst(this.ray, DoubleSide, 0, MAX_SHOT_DISTANCE) ?? null;
    this.lastWallDistance = hit ? hit.distance : Infinity;
    return this.lastWallDistance;
  }
}
