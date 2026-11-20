import type { Object3D } from 'three';
import { createCameraPose, flyThroughPose } from '../rules/flyThrough';

/**
 * Moves the camera along the title fly through path (rules/flyThrough.ts). The player controller takes the
 * camera back with `teleport` when the run starts. Allocation free.
 */
export class TitleFlyThrough {
  private readonly pose = createCameraPose();

  constructor(private readonly camera: Object3D) {}

  /** `seconds` is the time since the title opened. */
  update(seconds: number): void {
    const { pose, camera } = this;
    flyThroughPose(seconds, pose);
    camera.position.set(pose.x, pose.y, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
  }
}
