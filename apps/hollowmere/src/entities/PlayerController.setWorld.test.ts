import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { buildColliders } from '../level/colliders';
import { parseLayout, type LayoutBounds } from '../level/layout';
import { PlayerController } from './PlayerController';
import { EYE_HEIGHT, PLAYER_RADIUS } from './playerMath';

const FRAME = 1 / 60;
const LAYOUT_BOUNDS: LayoutBounds = { min: [-30, -1, -30], max: [30, 10, 30] };
const wall = buildColliders(
  parseLayout([{ kit: 'wall_wood', pos: [0, 0, -10], rotY: -Math.PI / 2, scale: 10 }], LAYOUT_BOUNDS),
);
wall.geometry.computeBoundingBox();
const wallFace = wall.geometry.boundingBox!.max.z;

const wide = { minX: -20, maxX: 20, minZ: -30, maxZ: 30 };
const narrow = { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };

function makePlayer(): { player: PlayerController; camera: PerspectiveCamera } {
  const camera = new PerspectiveCamera();
  camera.position.set(0, EYE_HEIGHT, 0);
  return { player: new PlayerController(camera, { bounds: wide }), camera };
}

function walkForward(player: PlayerController, seconds: number): void {
  player.setMoveInput(1, 0);
  for (let t = 0; t < seconds; t += FRAME) player.update(FRAME);
}

describe('PlayerController.setWorld', () => {
  it('uses the new bounds from then on', () => {
    const { player } = makePlayer();
    player.setWorld({ bounds: narrow });
    player.teleport(10, 10);
    expect(player.x).toBeCloseTo(narrow.maxX - PLAYER_RADIUS);
    expect(player.z).toBeCloseTo(narrow.maxZ - PLAYER_RADIUS);
    walkForward(player, 3);
    expect(player.z).toBeGreaterThanOrEqual(narrow.minZ + PLAYER_RADIUS - 1e-6);
  });

  it('uses the new colliders, and drops them when the new world has none', () => {
    const { player } = makePlayer();
    player.setWorld({ bounds: wide, bvh: wall.bvh });
    walkForward(player, 8);
    expect(player.z).toBeGreaterThanOrEqual(wallFace + PLAYER_RADIUS - 0.02);

    player.setWorld({ bounds: wide });
    player.teleport(0, 0);
    walkForward(player, 8);
    expect(player.z).toBeLessThan(wallFace);
  });

  it('uses the new ground height, and goes flat when none is given', () => {
    const { player, camera } = makePlayer();
    player.setWorld({ bounds: wide, groundHeight: () => 0.5 });
    player.teleport(0, 0);
    expect(player.feetY).toBeCloseTo(0.5);
    expect(camera.position.y).toBeCloseTo(0.5 + EYE_HEIGHT);

    player.setWorld({ bounds: wide });
    player.teleport(0, 0);
    expect(player.feetY).toBe(0);
  });

  it('keeps the position and look until teleport', () => {
    const { player } = makePlayer();
    player.teleport(3, -4, 1.2, 0.3);
    player.setWorld({ bounds: wide });
    expect(player.x).toBe(3);
    expect(player.z).toBe(-4);
    expect(player.yaw).toBe(1.2);
    expect(player.pitch).toBeCloseTo(0.3);
  });
});
