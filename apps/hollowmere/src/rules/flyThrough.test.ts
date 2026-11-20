import { describe, expect, it } from 'vitest';
import { createCameraPose, FLY_THROUGH_SECONDS, flyThroughPose } from './flyThrough';

describe('flyThroughPose', () => {
  it('starts at the gate end of the street and ends near the moon end', () => {
    const start = flyThroughPose(0, createCameraPose());
    expect(start.z).toBeCloseTo(17, 5);
    const nearEnd = flyThroughPose(FLY_THROUGH_SECONDS - 0.01, createCameraPose());
    expect(nearEnd.z).toBeLessThan(-14);
  });

  it('starts again after one pass', () => {
    const a = flyThroughPose(7.3, createCameraPose());
    const b = flyThroughPose(7.3 + FLY_THROUGH_SECONDS, createCameraPose());
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.z).toBeCloseTo(a.z, 9);
    expect(b.yaw).toBeCloseTo(a.yaw, 9);
  });

  it('stays in the street, faces down it and moves toward the moon over the whole pass', () => {
    const pose = createCameraPose();
    let lastZ = Infinity;
    for (let t = 0; t < FLY_THROUGH_SECONDS; t += 0.05) {
      flyThroughPose(t, pose);
      expect(Number.isFinite(pose.x + pose.y + pose.z + pose.yaw + pose.pitch)).toBe(true);
      expect(Math.abs(pose.x)).toBeLessThan(2.5);
      expect(pose.z).toBeLessThanOrEqual(lastZ + 1e-9);
      expect(Math.abs(pose.yaw)).toBeLessThan(Math.PI / 4);
      expect(pose.pitch).toBeGreaterThan(0);
      lastZ = pose.z;
    }
  });

  it('reads a negative or broken time as the start', () => {
    const start = flyThroughPose(0, createCameraPose());
    for (const bad of [-3, Number.NaN, Infinity]) {
      const pose = flyThroughPose(bad, createCameraPose());
      expect(pose.z).toBeCloseTo(start.z, 9);
    }
  });

  it('writes into the pose it is given', () => {
    const pose = createCameraPose();
    expect(flyThroughPose(5, pose)).toBe(pose);
  });
});
