import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Box3, Vector3 } from 'three';
import { DEFAULT_POST_SETTINGS } from '../render/postSettings';
import {
  COBBLE_STONE,
  CURB_STONE,
  STONE_BEVEL,
  STONE_FACE_TOKENS,
  nominalStoneSize,
  stoneBlockGeometry,
  stoneMatrix,
  streetStones,
  type CobbleStreet,
  type StreetStone,
} from './cobbles';
import { STREET, STREET_COBBLES } from './street.layout';

/** World box of a stone (its block turned, tilted and scaled like the instance). */
function stoneBox(stone: StreetStone, street: CobbleStreet): Box3 {
  const nominal = nominalStoneSize(stone.kind, street);
  const geometry = stoneBlockGeometry(nominal);
  geometry.applyMatrix4(stoneMatrix(stone, nominal));
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

/** Overlap of two boxes on the ground plane, in meters (negative if apart). */
function groundOverlap(a: Box3, b: Box3): number {
  const x = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
  const z = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
  return Math.min(x, z);
}

const stones = streetStones(STREET_COBBLES);
const cobbles = stones.filter((s) => s.kind === 'cobble');
const curbs = stones.filter((s) => s.kind === 'curb');

describe('street stones', () => {
  it('builds large chunky cobbles, long side across the street, in a running bond', () => {
    expect(cobbles.length).toBeGreaterThan(800);
    for (const stone of cobbles) {
      expect(stone.sizeX).toBeGreaterThanOrEqual(0.28);
      expect(stone.sizeX).toBeLessThanOrEqual(COBBLE_STONE.maxLength + 1e-9);
      expect(stone.sizeZ).toBe(COBBLE_STONE.depth);
      // 10 cm proud of the gap floor, give or take a few millimeters.
      expect(stone.sizeY).toBeGreaterThan(0.09);
    }
    // Neighbouring rows do not line their joints up.
    const rows = [...new Set(cobbles.map((s) => s.z))].slice(0, 2);
    const joints = rows.map((z) => cobbles.filter((s) => s.z === z).map((s) => +(s.x + s.sizeX / 2).toFixed(3)));
    const shared = joints[0]!.filter((x) => joints[1]!.includes(x));
    expect(shared.length).toBeLessThanOrEqual(1);
  });

  it('keeps every cobble on the road between the curbs, with no stone overlapping another', () => {
    const boxes = cobbles.map((s) => stoneBox(s, STREET_COBBLES));
    for (const box of boxes) {
      expect(box.min.x).toBeGreaterThan(-STREET.curb);
      expect(box.max.x).toBeLessThan(STREET.curb);
      expect(box.max.z).toBeLessThanOrEqual(STREET_COBBLES.fromZ);
      expect(box.min.z).toBeGreaterThanOrEqual(STREET_COBBLES.toZ);
    }
    // Rows are sorted by z, so only the same and the next row can touch.
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length && Math.abs(cobbles[j]!.z - cobbles[i]!.z) < 0.5; j += 1) {
        expect(groundOverlap(boxes[i]!, boxes[j]!)).toBeLessThan(0);
      }
    }
  });

  it('lines both road edges with a raised curb for the whole cobbled length', () => {
    for (const side of [-1, 1]) {
      const row = curbs.filter((s) => Math.sign(s.x) === side).sort((a, b) => b.z - a.z);
      expect(row.length).toBeGreaterThan(20);
      let z = STREET_COBBLES.fromZ;
      for (const stone of row) {
        // Street face on the road edge, top above the sidewalk.
        expect(Math.abs(stone.x) - stone.sizeX / 2).toBeCloseTo(STREET.curb, 6);
        expect(stone.y + stone.sizeY).toBeGreaterThan(STREET_COBBLES.curbTopY - 0.01);
        expect(stone.sizeZ).toBeGreaterThan(0.5);
        // Each stone follows the last one after a gap no wider than the cobble joints.
        const top = stone.z + stone.sizeZ / 2;
        expect(z - top).toBeLessThanOrEqual(CURB_STONE.gap + 1e-9);
        z = stone.z - stone.sizeZ / 2;
      }
      expect(z - STREET_COBBLES.toZ).toBeLessThan(1e-6);
    }
    expect(STREET_COBBLES.curbTopY - STREET_COBBLES.topY).toBeGreaterThan(0.12);
  });

  it('is the same on every call (seeded)', () => {
    expect(streetStones(STREET_COBBLES)).toEqual(stones);
  });

  it('fills any road width and length without overlaps or gaps wider than a joint', () => {
    fc.assert(
      fc.property(fc.double({ min: 1.5, max: 5, noNaN: true }), fc.double({ min: 1, max: 12, noNaN: true }), fc.integer(), (half, length, seed) => {
        const street: CobbleStreet = { ...STREET_COBBLES, roadHalfWidth: half, fromZ: length, toZ: 0, seed };
        const all = streetStones(street).filter((s) => s.kind === 'cobble');
        const rows = new Map<number, StreetStone[]>();
        for (const stone of all) rows.set(stone.z, [...(rows.get(stone.z) ?? []), stone]);
        for (const row of rows.values()) {
          let x = -half + COBBLE_STONE.gap;
          for (const stone of row) {
            expect(stone.x - stone.sizeX / 2).toBeCloseTo(x, 6);
            expect(stone.sizeX).toBeGreaterThan(0.2);
            x = stone.x + stone.sizeX / 2 + COBBLE_STONE.gap;
          }
          // The last stone ends one joint short of the far curb.
          expect(x).toBeCloseTo(half, 6);
        }
      }),
    );
  });
});

describe('stone block geometry', () => {
  const size = nominalStoneSize('cobble', STREET_COBBLES);
  const geometry = stoneBlockGeometry(size);

  it('has a top, a bevel and sides as three groups, each with its palette token', () => {
    expect(geometry.groups.map((g) => g.materialIndex)).toEqual([0, 1, 2]);
    expect(geometry.groups.map((g) => g.count)).toEqual([6, 24, 24]);
    expect(STONE_FACE_TOKENS.cobble).toEqual({ top: 'stone-blue', bevel: 'mist', side: 'night-navy' });
    const box = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never);
    expect(box.min.toArray()).toEqual([-size.x / 2, 0, -size.z / 2].map((v) => expect.closeTo(v, 6)));
    expect(box.max.toArray()).toEqual([size.x / 2, size.y, size.z / 2].map((v) => expect.closeTo(v, 6)));
  });

  it('faces every triangle outward', () => {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const center = new Vector3(0, size.y / 2, 0);
    const p = new Vector3();
    const n = new Vector3();
    for (let i = 0; i < position.count; i += 3) {
      p.set(0, 0, 0);
      for (let k = 0; k < 3; k += 1) p.add(new Vector3().fromBufferAttribute(position, i + k));
      p.divideScalar(3).sub(center);
      n.fromBufferAttribute(normal, i);
      expect(n.dot(p)).toBeGreaterThan(0);
    }
  });

  it('bevels the top below the ink crease angle, so no line splits a stone from its rim', () => {
    const bend = Math.atan2(STONE_BEVEL.drop, STONE_BEVEL.inset);
    expect(1 - Math.cos(bend)).toBeLessThan(DEFAULT_POST_SETTINGS.outline.normalThreshold);
    // Bevel to side is a sharp edge: a full ink line.
    expect(1 - Math.cos(Math.PI / 2 - bend)).toBeGreaterThan(DEFAULT_POST_SETTINGS.outline.normalThreshold * 1.5);
  });
});
