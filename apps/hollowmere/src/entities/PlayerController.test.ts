import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Line3, PerspectiveCamera, Vector3 } from 'three';
import type { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { buildColliders } from '../level/colliders';
import { parseLayout, type LayoutBounds } from '../level/layout';
import { SPAWN, STREET, STREET_LAYOUT, STREET_LAYOUT_BOUNDS, STREET_WALK_BOUNDS, walkHeight } from '../level/street.layout';
import { PlayerController } from './PlayerController';
import { EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_RADIUS, type WalkBounds } from './playerMath';

/** Longest overlap with a collider that still counts as touching (meters). */
const TOLERANCE = 0.02;
const FRAME = 1 / 60;

/** Deepest overlap of the player capsule with the colliders, in meters (0 when clear). */
function penetration(bvh: MeshBVH, player: PlayerController): number {
  const segment = new Line3(
    new Vector3(player.x, player.feetY + PLAYER_RADIUS, player.z),
    new Vector3(player.x, player.feetY + PLAYER_HEIGHT - PLAYER_RADIUS, player.z),
  );
  const box = {
    min: segment.start.clone().addScalar(-PLAYER_RADIUS),
    max: segment.end.clone().addScalar(PLAYER_RADIUS),
  };
  let deepest = 0;
  const point = new Vector3();
  bvh.shapecast({
    intersectsBounds: (b) =>
      b.max.x >= box.min.x && b.min.x <= box.max.x && b.max.y >= box.min.y && b.min.y <= box.max.y && b.max.z >= box.min.z && b.min.z <= box.max.z,
    intersectsTriangle: (triangle: ExtendedTriangle) => {
      deepest = Math.max(deepest, PLAYER_RADIUS - triangle.closestPointToSegment(segment, point));
      return false;
    },
  });
  return deepest;
}

function makePlayer(
  bvh: MeshBVH | undefined,
  start: [number, number],
  bounds: WalkBounds = STREET_WALK_BOUNDS,
  ground: (x: number, z: number) => number = walkHeight,
): PlayerController {
  const camera = new PerspectiveCamera();
  camera.position.set(start[0], EYE_HEIGHT, start[1]);
  return new PlayerController(camera, { ...(bvh ? { bvh } : {}), bounds, groundHeight: ground });
}

/** Walks for `seconds` of frames holding the given input. */
function walk(player: PlayerController, forward: number, strafe: number, seconds: number): void {
  player.setMoveInput(forward, strafe);
  for (let t = 0; t < seconds; t += FRAME) player.update(FRAME);
}

// One wall module at 10x scale (10 m wide, 10 m high, 1 m thick) across the walkway, outer face toward +Z.
const WALL_BOUNDS: LayoutBounds = { min: [-30, -1, -30], max: [30, 10, 30] };
const wall = buildColliders(
  parseLayout([{ kit: 'wall_wood', pos: [0, 0, -10], rotY: -Math.PI / 2, scale: 10 }], WALL_BOUNDS),
);
wall.geometry.computeBoundingBox();
const wallFace = wall.geometry.boundingBox!.max.z;
const wideBounds = { minX: -20, maxX: 20, minZ: -30, maxZ: 30 };

describe('PlayerController with a wall', () => {
  it('has the wall face between the player and the far end', () => {
    expect(wallFace).toBeGreaterThan(-7);
    expect(wallFace).toBeLessThan(-4);
  });

  it('walks forward freely, then is blocked at one radius from the wall', () => {
    const player = makePlayer(wall.bvh, [0, 0], wideBounds, () => 0);
    walk(player, 1, 0, 1);
    expect(player.z).toBeLessThan(-1);
    walk(player, 1, 0, 8);
    expect(player.z).toBeGreaterThanOrEqual(wallFace + PLAYER_RADIUS - TOLERANCE);
    expect(player.z).toBeLessThan(wallFace + PLAYER_RADIUS + 0.1);
    expect(Math.abs(player.x)).toBeLessThan(1e-3);
  });

  it('slides along the wall when walking into it at an angle', () => {
    const player = makePlayer(wall.bvh, [0, 0], wideBounds, () => 0);
    walk(player, 1, 0, 8);
    const x0 = player.x;
    // Face -X while holding forward, so the wall is hit at an angle.
    player.yaw = Math.PI / 4;
    walk(player, 1, 0, 1);
    expect(player.x).toBeLessThan(x0 - 1);
    expect(player.z).toBeGreaterThanOrEqual(wallFace + PLAYER_RADIUS - TOLERANCE);
  });

  it('is not carried through the wall by a long frame', () => {
    const player = makePlayer(wall.bvh, [0, 0], wideBounds, () => 0);
    player.setMoveInput(1, 0);
    for (let i = 0; i < 600; i += 1) player.update(1); // one second frames, clamped by MAX_DELTA
    expect(player.z).toBeGreaterThanOrEqual(wallFace + PLAYER_RADIUS - TOLERANCE);
  });

  it('never ends inside the wall or outside the bounds, for any walk', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            forward: fc.constantFrom(-1, 0, 1),
            strafe: fc.constantFrom(-1, 0, 1),
            turn: fc.double({ min: -3, max: 3, noNaN: true }),
            frames: fc.integer({ min: 1, max: 40 }),
            dt: fc.double({ min: 0.004, max: 0.1, noNaN: true }),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        (moves) => {
          const player = makePlayer(wall.bvh, [0, 0], wideBounds, () => 0);
          for (const move of moves) {
            player.yaw += move.turn;
            player.setMoveInput(move.forward, move.strafe);
            for (let i = 0; i < move.frames; i += 1) {
              player.update(move.dt);
              expect(penetration(wall.bvh, player)).toBeLessThanOrEqual(TOLERANCE);
              expect(player.x).toBeGreaterThanOrEqual(wideBounds.minX + PLAYER_RADIUS - 1e-9);
              expect(player.x).toBeLessThanOrEqual(wideBounds.maxX - PLAYER_RADIUS + 1e-9);
              expect(player.z).toBeGreaterThanOrEqual(wideBounds.minZ + PLAYER_RADIUS - 1e-9);
              expect(player.z).toBeLessThanOrEqual(wideBounds.maxZ - PLAYER_RADIUS + 1e-9);
            }
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('PlayerController basics', () => {
  it('writes the eye pose to the camera and turns with the mouse', () => {
    const camera = new PerspectiveCamera();
    camera.position.set(1, EYE_HEIGHT, 2);
    const player = new PlayerController(camera, { bounds: wideBounds });
    expect(camera.position.y).toBeCloseTo(EYE_HEIGHT);
    player.look(100, 50, 0.01);
    player.update(FRAME);
    expect(camera.rotation.y).toBeCloseTo(-1);
    expect(camera.rotation.x).toBeCloseTo(-0.5);
    expect(camera.rotation.order).toBe('YXZ');
  });

  it('limits the pitch and accelerates smoothly instead of jumping to full speed', () => {
    const player = makePlayer(undefined, [0, 0], wideBounds, () => 0);
    player.look(0, -1e6);
    expect(player.pitch).toBeLessThan(Math.PI / 2);
    player.setMoveInput(1, 0);
    player.update(FRAME);
    const first = Math.abs(player.vz);
    for (let i = 0; i < 60; i += 1) player.update(FRAME);
    expect(first).toBeGreaterThan(0);
    expect(Math.abs(player.vz)).toBeGreaterThan(first * 3);
  });

  it('puts the eye a step higher on the sidewalk, without a jump', () => {
    const player = makePlayer(undefined, [0, 0], wideBounds, (x) => (x > 2 ? 0.1 : 0));
    player.teleport(3, 0);
    expect(player.feetY).toBeCloseTo(0.1);
    player.teleport(0, 0);
    player.setMoveInput(0, 1);
    let previous = player.feetY;
    for (let i = 0; i < 120; i += 1) {
      player.update(FRAME);
      expect(player.feetY - previous).toBeLessThan(0.1);
      previous = player.feetY;
    }
    expect(player.feetY).toBeCloseTo(0.1, 2);
  });
});

describe('PlayerController in the street', () => {
  const entries = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
  const { bvh } = buildColliders(entries);

  it('spawns at the start of the street, clear of every collider', () => {
    const player = makePlayer(bvh, [SPAWN[0], SPAWN[2]]);
    expect(player.z).toBeCloseTo(SPAWN[2]);
    expect(player.x).toBeCloseTo(SPAWN[0]);
    expect(penetration(bvh, player)).toBeLessThanOrEqual(TOLERANCE);
  });

  it('walks the whole street down the middle and stops at the street end', () => {
    const player = makePlayer(bvh, [SPAWN[0], SPAWN[2]]);
    walk(player, 1, 0, 14);
    expect(player.z).toBeCloseTo(STREET.endZ + PLAYER_RADIUS, 1);
  });

  it('cannot leave the street through the start, either side or the end', () => {
    for (const [forward, strafe, yaw] of [
      [1, 0, Math.PI],
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
    ] as const) {
      const player = makePlayer(bvh, [SPAWN[0], 0]);
      player.yaw = yaw;
      walk(player, forward, strafe, 12);
      expect(Math.abs(player.x)).toBeLessThanOrEqual(STREET.halfWidth - PLAYER_RADIUS + 1e-9);
      expect(player.z).toBeLessThanOrEqual(STREET.startZ - PLAYER_RADIUS + 1e-9);
      expect(player.z).toBeGreaterThanOrEqual(STREET.endZ + PLAYER_RADIUS - 1e-9);
      expect(penetration(bvh, player)).toBeLessThanOrEqual(TOLERANCE);
    }
  });

  it('is stopped by the house walls themselves, even with the street bounds out of the way', () => {
    const open = { minX: -12, maxX: 12, minZ: STREET.endZ, maxZ: STREET.startZ };
    for (let z = -18; z <= 10; z += 4) {
      for (const strafe of [-1, 1]) {
        const player = makePlayer(bvh, [0, z], open);
        walk(player, 0, strafe, 6);
        expect(Math.abs(player.x), `z ${z}, strafe ${strafe}`).toBeLessThanOrEqual(STREET.halfWidth - PLAYER_RADIUS + 0.05);
        expect(penetration(bvh, player)).toBeLessThanOrEqual(TOLERANCE);
      }
    }
  });

  it('never ends inside a wall or prop, for any walk from the spawn', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            forward: fc.constantFrom(-1, 0, 1),
            strafe: fc.constantFrom(-1, 0, 1),
            turn: fc.double({ min: -3, max: 3, noNaN: true }),
            frames: fc.integer({ min: 1, max: 60 }),
          }),
          { minLength: 1, maxLength: 25 },
        ),
        (moves) => {
          const player = makePlayer(bvh, [SPAWN[0], SPAWN[2]]);
          for (const move of moves) {
            player.yaw += move.turn;
            player.setMoveInput(move.forward, move.strafe);
            for (let i = 0; i < move.frames; i += 1) {
              player.update(FRAME);
              expect(penetration(bvh, player)).toBeLessThanOrEqual(TOLERANCE);
              expect(player.x).toBeGreaterThanOrEqual(STREET_WALK_BOUNDS.minX + PLAYER_RADIUS - 1e-9);
              expect(player.x).toBeLessThanOrEqual(STREET_WALK_BOUNDS.maxX - PLAYER_RADIUS + 1e-9);
              expect(player.z).toBeGreaterThanOrEqual(STREET_WALK_BOUNDS.minZ + PLAYER_RADIUS - 1e-9);
              expect(player.z).toBeLessThanOrEqual(STREET_WALK_BOUNDS.maxZ - PLAYER_RADIUS + 1e-9);
            }
          }
        },
      ),
      { numRuns: 30 },
    );
  });
});
