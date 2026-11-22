import fc from 'fast-check';
import { BufferAttribute, BufferGeometry } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { describe, expect, it } from 'vitest';
import { CapsuleBody } from './CapsuleBody';
import type { WalkBounds } from './playerMath';

/** How far a capsule center may sit inside "radius from a box" and still count as touching (meters). */
const TOLERANCE = 0.02;
const HEIGHT = 1.7;
const BOX_HEIGHT = 3;
const BOUNDS: WalkBounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
const CELL = 6;
const CELL_CENTERS = [-CELL, 0, CELL] as const;

interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Corner index is ix + 2 * iy + 4 * iz (0 is the min side, 1 the max side). Each face is a quad of corners in
 * order around its edge, split into two triangles.
 */
const FACES: readonly (readonly [number, number, number, number])[] = [
  [0, 2, 6, 4],
  [1, 3, 7, 5],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 1, 3, 2],
  [4, 5, 7, 6],
];

/** One BVH over closed boxes standing on the ground, like the level colliders. */
function buildBvh(boxes: readonly Box[]): MeshBVH {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const box of boxes) {
    const base = positions.length / 3;
    for (let corner = 0; corner < 8; corner += 1) {
      positions.push(
        corner & 1 ? box.maxX : box.minX,
        corner & 2 ? BOX_HEIGHT : 0,
        corner & 4 ? box.maxZ : box.minZ,
      );
    }
    for (const [a, b, c, d] of FACES) indices.push(base + a, base + b, base + c, base + a, base + c, base + d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  return new MeshBVH(geometry);
}

/** Horizontal distance from a point to a box (0 inside it). */
function distanceToBox(x: number, z: number, box: Box): number {
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  return Math.hypot(dx, dz);
}

/**
 * Up to one box per cell of a 3 x 3 grid. Boxes stay inside their cell's reach, so any two boxes, and any box
 * and the bounds, are at least 1.6 m apart: a capsule of radius up to 0.5 always fits between them.
 */
const arbBoxes: fc.Arbitrary<Box[]> = fc
  .array(
    fc.option(
      fc.record({
        jitterX: fc.double({ min: -0.4, max: 0.4, noNaN: true }),
        jitterZ: fc.double({ min: -0.4, max: 0.4, noNaN: true }),
        halfX: fc.double({ min: 0.3, max: 1.8, noNaN: true }),
        halfZ: fc.double({ min: 0.3, max: 1.8, noNaN: true }),
      }),
      { nil: undefined },
    ),
    { minLength: 9, maxLength: 9 },
  )
  .map((cells) => {
    const boxes: Box[] = [];
    cells.forEach((cell, i) => {
      if (!cell) return;
      const cx = CELL_CENTERS[i % 3]! + cell.jitterX;
      const cz = CELL_CENTERS[Math.floor(i / 3)]! + cell.jitterZ;
      boxes.push({ minX: cx - cell.halfX, maxX: cx + cell.halfX, minZ: cz - cell.halfZ, maxZ: cz + cell.halfZ });
    });
    return boxes;
  });

// Feature: hollowmere-gameplay, Property 18: Capsules never end up inside colliders
// **Validates: Requirements 10.11**
describe('CapsuleBody properties', () => {
  it('ends every step at least its radius from every box and inside the walk bounds', () => {
    fc.assert(
      fc.property(
        arbBoxes,
        fc.double({ min: 0.25, max: 0.5, noNaN: true }),
        fc.double({ min: BOUNDS.minX, max: BOUNDS.maxX, noNaN: true }),
        fc.double({ min: BOUNDS.minZ, max: BOUNDS.maxZ, noNaN: true }),
        // Small moves are walking, large ones are knockback pushes.
        fc.array(
          fc.record({
            dx: fc.double({ min: -4, max: 4, noNaN: true }),
            dz: fc.double({ min: -4, max: 4, noNaN: true }),
            small: fc.boolean(),
          }),
          { minLength: 1, maxLength: 25 },
        ),
        (boxes, radius, startX, startZ, moves) => {
          // The start is outside every box (the capsule may still touch one; the first collision pushes it out).
          fc.pre(boxes.every((box) => distanceToBox(startX, startZ, box) > 0.01));

          const body = new CapsuleBody(radius, HEIGHT, { bvh: buildBvh(boxes), bounds: BOUNDS });
          body.place(startX, startZ);
          body.collide();

          const check = (): void => {
            expect(body.x).toBeGreaterThanOrEqual(BOUNDS.minX + radius - 1e-9);
            expect(body.x).toBeLessThanOrEqual(BOUNDS.maxX - radius + 1e-9);
            expect(body.z).toBeGreaterThanOrEqual(BOUNDS.minZ + radius - 1e-9);
            expect(body.z).toBeLessThanOrEqual(BOUNDS.maxZ - radius + 1e-9);
            for (const box of boxes) {
              expect(distanceToBox(body.x, body.z, box)).toBeGreaterThanOrEqual(radius - TOLERANCE);
            }
          };

          check();
          for (const move of moves) {
            const scale = move.small ? 0.1 : 1;
            body.moveBy(move.dx * scale, move.dz * scale);
            check();
          }
        },
      ),
      { numRuns: 150 },
    );
  }, 30_000);

  it('is stopped by a wall in front of it', () => {
    const wall: Box = { minX: -5, maxX: 5, minZ: -3, maxZ: -2 };
    const body = new CapsuleBody(0.4, HEIGHT, { bvh: buildBvh([wall]), bounds: BOUNDS });
    body.place(0, 0);
    body.collide();
    body.moveBy(0, -6);
    expect(body.z).toBeGreaterThanOrEqual(wall.maxZ + 0.4 - TOLERANCE);
    expect(body.z).toBeLessThan(wall.maxZ + 0.5);
  });
});
