import { afterEach, describe, expect, it } from 'vitest';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { disposeToonMaterials } from '../render/toonMaterials';
import { BONE_HEAP_ACTORS, BONE_HEAP_CAPACITY, BoneHeaps, PIECES_PER_PILE } from './BoneHeaps';
import { DAZE_STAR_ACTORS, DAZE_STAR_CAPACITY, DazeStars, STARS_PER_SKELETON, STAR_RING_RADIUS } from './DazeStars';

afterEach(() => {
  disposeToonMaterials();
});

/** Position and uniform scale of instance `i`. */
function instance(mesh: BoneHeaps['mesh'], i: number): { position: Vector3; scale: number } {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  // Read the elements: `decompose` reports a scale of 1 for a flat (zero scale) matrix.
  const e = matrix.elements;
  return { position: new Vector3(e[12], e[13], e[14]), scale: Math.hypot(e[0]!, e[1]!, e[2]!) };
}

describe('BoneHeaps', () => {
  it('is one instanced mesh of 24 pieces, 6 per pile for 4 piles, all hidden at first', () => {
    const heaps = new BoneHeaps();
    expect(heaps.mesh.count).toBe(BONE_HEAP_CAPACITY);
    expect(BONE_HEAP_CAPACITY).toBe(PIECES_PER_PILE * BONE_HEAP_ACTORS);
    for (let i = 0; i < BONE_HEAP_CAPACITY; i++) expect(instance(heaps.mesh, i).scale).toBe(0);
    expect(heaps.isShown(0)).toBe(false);
  });

  it('a settled pile lies on the floor around its center, and only its own pieces change', () => {
    const heaps = new BoneHeaps();
    heaps.set(1, 3, 0.5, -4, 0, 1);
    for (let k = 0; k < PIECES_PER_PILE; k++) {
      const piece = instance(heaps.mesh, PIECES_PER_PILE + k);
      expect(piece.scale).toBeGreaterThan(0.5);
      expect(Math.hypot(piece.position.x - 3, piece.position.z + 4)).toBeLessThan(0.45);
      expect(piece.position.y).toBeGreaterThan(0.5);
      expect(piece.position.y).toBeLessThan(0.7);
    }
    expect(instance(heaps.mesh, 0).scale).toBe(0);
    expect(instance(heaps.mesh, 2 * PIECES_PER_PILE).scale).toBe(0);
    expect(heaps.isShown(1)).toBe(true);
  });

  it('a falling pile starts higher, a reassembling pile shrinks, and hide takes it away', () => {
    const heaps = new BoneHeaps();
    heaps.set(0, 0, 0, 0, 0, 1);
    const settled = instance(heaps.mesh, 0).position.y;
    heaps.set(0, 0, 0, 0, 0.9, 1);
    expect(instance(heaps.mesh, 0).position.y).toBeGreaterThan(settled + 0.8);
    heaps.set(0, 0, 0, 0, 0.3, 0.25);
    expect(instance(heaps.mesh, 0).scale).toBeLessThan(0.25);
    heaps.hide(0);
    expect(heaps.isShown(0)).toBe(false);
    expect(instance(heaps.mesh, 0).scale).toBe(0);
  });

  it('commit uploads only when something changed', () => {
    const heaps = new BoneHeaps();
    heaps.commit();
    const version = heaps.mesh.instanceMatrix.version;
    heaps.commit();
    expect(heaps.mesh.instanceMatrix.version).toBe(version);
    heaps.set(0, 0, 0, 0, 0, 1);
    heaps.commit();
    expect(heaps.mesh.instanceMatrix.version).toBe(version + 1);
  });
});

describe('DazeStars', () => {
  it('is one instanced mesh of 12 stars, 3 per skeleton for 4 skeletons, all hidden at first', () => {
    const stars = new DazeStars();
    expect(stars.mesh.count).toBe(DAZE_STAR_CAPACITY);
    expect(DAZE_STAR_CAPACITY).toBe(STARS_PER_SKELETON * DAZE_STAR_ACTORS);
    for (let i = 0; i < DAZE_STAR_CAPACITY; i++) expect(instance(stars.mesh, i).scale).toBe(0);
  });

  it('puts three stars on a ring above the head that turns with time, and hide takes them away', () => {
    const stars = new DazeStars();
    const facing = new Quaternion();
    stars.set(2, 1, 1.95, 5, 0, facing);
    const first = instance(stars.mesh, 2 * STARS_PER_SKELETON).position.clone();
    for (let i = 0; i < STARS_PER_SKELETON; i++) {
      const { position, scale } = instance(stars.mesh, 2 * STARS_PER_SKELETON + i);
      expect(scale).toBeGreaterThan(0);
      expect(Math.hypot(position.x - 1, position.z - 5)).toBeCloseTo(STAR_RING_RADIUS, 4);
      expect(position.y).toBeCloseTo(1.95, 0);
    }
    stars.set(2, 1, 1.95, 5, 0.3, facing);
    const later = instance(stars.mesh, 2 * STARS_PER_SKELETON).position;
    expect(later.distanceTo(first)).toBeGreaterThan(0.05);
    expect(stars.isShown(2)).toBe(true);
    stars.hide(2);
    expect(stars.isShown(2)).toBe(false);
    expect(instance(stars.mesh, 2 * STARS_PER_SKELETON).scale).toBe(0);
  });
});
