import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { PerspectiveCamera } from 'three';
import { STREET_WALK_BOUNDS, walkHeight } from '../level/street.layout';
import { PlayerController, TURN_RATE } from './PlayerController';
import { EYE_HEIGHT, MAX_DELTA, MAX_PITCH, clampPitch } from './playerMath';

function makePlayer(yaw: number, pitch: number): PlayerController {
  const camera = new PerspectiveCamera();
  camera.position.set(0, EYE_HEIGHT, 10);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  return new PlayerController(camera, { bounds: STREET_WALK_BOUNDS, groundHeight: walkHeight });
}

describe('PlayerController arrow key turning', () => {
  it('turns at 90 degrees per second', () => {
    expect(TURN_RATE).toBeCloseTo(Math.PI / 2, 12);
    const player = makePlayer(0, 0);
    player.setTurnInput(1, 0);
    for (let i = 0; i < 60; i += 1) player.update(1 / 60);
    expect(player.yaw).toBeCloseTo(Math.PI / 2, 9);
    player.setTurnInput(0, 0);
    player.update(1 / 60);
    expect(player.yaw).toBeCloseTo(Math.PI / 2, 9);
  });

  it('Up Arrow looks up and stops at the pitch limit', () => {
    const player = makePlayer(0, 0);
    player.setTurnInput(0, 1);
    for (let i = 0; i < 120; i += 1) player.update(1 / 60);
    expect(player.pitch).toBe(MAX_PITCH);
  });

  // Feature: hollowmere-gameplay, Property 33: Arrow keys turn at 90 degrees per second
  it('Property 33: one update turns the yaw by input times TURN_RATE times the delta, and keeps the pitch clamped', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(-1, 0, 1),
        fc.constantFrom(-1, 0, 1),
        fc.double({ min: 1e-4, max: MAX_DELTA, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: -MAX_PITCH, max: MAX_PITCH, noNaN: true }),
        (yawInput, pitchInput, dt, startYaw, startPitch) => {
          const player = makePlayer(startYaw, startPitch);
          const yaw = player.yaw;
          const pitch = player.pitch;
          player.setTurnInput(yawInput, pitchInput);
          player.update(dt);
          expect(player.yaw - yaw).toBeCloseTo(yawInput * TURN_RATE * dt, 9);
          expect(player.pitch).toBeCloseTo(clampPitch(pitch + pitchInput * TURN_RATE * dt), 9);
          expect(Math.abs(player.pitch)).toBeLessThanOrEqual(MAX_PITCH);
        },
      ),
      { numRuns: 200 },
    );
  });
});
