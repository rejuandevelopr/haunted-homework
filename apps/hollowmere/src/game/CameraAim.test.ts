import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { buildColliders } from '../level/colliders';
import { parseLayout, type LayoutBounds } from '../level/layout';
import { TargetKind, createTargetSet, type TargetSet } from '../rules/hitscan';
import { CameraAim } from './CameraAim';

// One wall module at 10x scale across the view, 10 m in front of the camera (same as PlayerController.test.ts).
const WALL_BOUNDS: LayoutBounds = { min: [-30, -1, -30], max: [30, 10, 30] };
const wall = buildColliders(parseLayout([{ kit: 'wall_wood', pos: [0, 0, -10], rotY: -Math.PI / 2, scale: 10 }], WALL_BOUNDS));

function camera(yaw = 0): PerspectiveCamera {
  const cam = new PerspectiveCamera(70, 16 / 9, 0.1, 200);
  cam.position.set(0, 1.6, 0);
  cam.rotation.set(0, yaw, 0, 'YXZ');
  return cam;
}

function add(set: TargetSet, x: number, y: number, z: number, answer = true): void {
  const i = set.count;
  set.x[i] = x;
  set.y[i] = y;
  set.z[i] = z;
  set.radius[i] = 0.4;
  set.kind[i] = TargetKind.Wisp;
  set.ref[i] = i;
  set.answerTarget[i] = answer ? 1 : 0;
  set.count = i + 1;
}

describe('CameraAim', () => {
  it('stops at the wall: a shot with no target meets it, a target behind it is a miss', () => {
    const aim = new CameraAim(camera(), wall.bvh);
    const set = createTargetSet();
    expect(aim.firstHit(set)).toBe(-1);
    wall.geometry.computeBoundingBox();
    expect(aim.lastWallDistance).toBeCloseTo(-wall.geometry.boundingBox!.max.z, 3);

    add(set, 0, 1.6, -20);
    expect(aim.firstHit(set)).toBe(-1);
  });

  it('hits the closest target in front of the wall', () => {
    const aim = new CameraAim(camera(), wall.bvh);
    const set = createTargetSet();
    add(set, 0, 1.6, -3);
    add(set, 0, 1.6, -2);
    add(set, 3, 1.6, -2);
    expect(aim.firstHit(set)).toBe(1);
  });

  it('without colliders, nothing blocks the shot', () => {
    const aim = new CameraAim(camera(), null);
    const set = createTargetSet();
    add(set, 0, 1.6, -50);
    expect(aim.firstHit(set)).toBe(0);
    expect(aim.lastWallDistance).toBe(Infinity);
    aim.setColliders(wall.bvh);
    expect(aim.firstHit(set)).toBe(-1);
  });

  it('follows the camera turning', () => {
    const aim = new CameraAim(camera(Math.PI / 2), wall.bvh);
    const set = createTargetSet();
    // Yaw +90 degrees looks down -X.
    add(set, -5, 1.6, 0);
    expect(aim.firstHit(set)).toBe(0);
  });

  it('digit keys count the answer targets on screen from the left', () => {
    const aim = new CameraAim(camera(), wall.bvh);
    const set = createTargetSet();
    add(set, 1, 1.6, -5); // 0: right
    add(set, -1, 1.6, -5); // 1: left
    add(set, 0, 1.6, 5); // 2: behind the camera
    add(set, 0, 1.6, -5, false); // 3: not an answer target
    add(set, 0.2, 1.6, -5); // 4: middle
    expect(aim.nthFromLeft(set, 1)).toBe(1);
    expect(aim.nthFromLeft(set, 2)).toBe(4);
    expect(aim.nthFromLeft(set, 3)).toBe(0);
    expect(aim.nthFromLeft(set, 4)).toBe(-1);
    expect(set.onScreen[2]).toBe(0);
  });
});
