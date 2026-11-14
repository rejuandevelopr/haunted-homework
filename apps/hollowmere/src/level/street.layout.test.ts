import { describe, expect, it } from 'vitest';
import { Box3, Ray, Vector3 } from 'three';
import { DEFAULT_SKY_SETTINGS, skyDirection } from '../render/skySettings';
import { getKitEntry, type KitKey } from './kitRegistry';
import { entryFootprint, findEmptyFloor, groupByKit, parseLayout, type PlacedEntry } from './layout';
import { layoutBounds, lightAnchors } from './SceneBuilder';
import { MODULE, SPAWN, STREET, STREET_LAYOUT, STREET_LAYOUT_BOUNDS, STREET_LENGTH } from './street.layout';

const entries = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
const inStreet = (z: number): boolean => z <= STREET.startZ && z >= STREET.endZ;
const ofKits = (...kits: KitKey[]): PlacedEntry[] => entries.filter((e) => kits.includes(e.kit));

/** The walkable street floor between the ground floor facades. */
const floor = { minX: -STREET.halfWidth, maxX: STREET.halfWidth, minZ: STREET.endZ, maxZ: STREET.startZ };

describe('street layout', () => {
  it('passes the layout parser (known kit keys, inside the bounds)', () => {
    expect(entries.length).toBe(STREET_LAYOUT.length);
  });

  it('is a narrow street about 40 m long and 10 m wide', () => {
    expect(STREET_LENGTH).toBe(40);
    expect(STREET.halfWidth * 2).toBeGreaterThanOrEqual(8);
    expect(STREET.halfWidth * 2).toBeLessThanOrEqual(10);
  });

  it('leaves no empty 4 by 4 m patch of street floor', () => {
    expect(findEmptyFloor(entries, floor, { size: 4 })).toBeNull();
  });

  it('keeps the floor rule without counting the lamp post arms', () => {
    const withoutPosts = entries.filter((e) => e.kit !== 'lamp_post');
    expect(findEmptyFloor(withoutPosts, floor, { size: 4 })).toBeNull();
  });

  it('puts a lamp post every 8 to 12 m and a light pool within 6 m of every step', () => {
    const posts = ofKits('lamp_post')
      .map((e) => e.pos[2])
      .sort((a, b) => b - a);
    for (let i = 1; i < posts.length; i += 1) {
      const gap = posts[i - 1]! - posts[i]!;
      expect(gap).toBeGreaterThanOrEqual(8);
      expect(gap).toBeLessThanOrEqual(12);
    }
    const pools = lightAnchors(entries).map((p) => p.z);
    for (let z = STREET.endZ; z <= STREET.startZ; z += 0.5) {
      expect(Math.min(...pools.map((p) => Math.abs(p - z))), `z ${z}`).toBeLessThanOrEqual(6);
    }
  });

  it('lines both sides with houses whose upper floors jut out and lean toward the street', () => {
    const facades = ofKits('wall_wood', 'wall_wood_door', 'wall_wood_shutters', 'wall_wood_window', 'wall_stone').filter(
      // Facing the street: rotY 0 or pi (stored rounded to 3 decimals).
      (e) => inStreet(e.pos[2]) && Math.abs(Math.sin(e.rotY)) < 0.01 && Math.abs(e.pos[0]) < STREET.halfWidth + MODULE,
    );
    for (const side of [-1, 1]) {
      const sideWalls = facades.filter((e) => Math.sign(e.pos[0]) === side);
      const ground = sideWalls.filter((e) => e.pos[1] === 0);
      const upper = sideWalls.filter((e) => e.pos[1] >= MODULE);
      expect(ground.length).toBeGreaterThan(5);
      expect(upper.length).toBeGreaterThan(5);
      const groundX = Math.min(...ground.map((e) => Math.abs(e.pos[0])));
      for (const wall of upper) expect(Math.abs(wall.pos[0])).toBeLessThan(groundX);
      for (const wall of sideWalls) {
        // The top of every facade wall tips toward the street center.
        const topX = wall.pos[0] + Math.cos(wall.rotY) * -Math.sin(wall.rotZ);
        expect(Math.abs(topX)).toBeLessThan(Math.abs(wall.pos[0]));
      }
    }
  });

  it('puts pumpkins on the doorstep of every street door', () => {
    const pumpkins = ofKits('pumpkin', 'pumpkin_jack', 'pumpkin_small');
    const doors = ofKits('wall_wood_door').filter((e) => e.pos[1] === 0 && inStreet(e.pos[2]));
    expect(doors.length).toBeGreaterThan(8);
    for (const door of doors) {
      const near = pumpkins.filter((p) => Math.abs(p.pos[2] - door.pos[2]) < 1.8 && Math.sign(p.pos[0]) === Math.sign(door.pos[0]));
      expect(near.length, `door at z ${door.pos[2]}`).toBeGreaterThanOrEqual(2);
      expect(near.some((p) => p.kit === 'pumpkin_jack')).toBe(true);
    }
  });

  it('has fences and a few graves near the start', () => {
    const nearStart = (e: PlacedEntry): boolean => e.pos[2] >= STREET.startZ - 8;
    expect(ofKits('grave_cross', 'grave_round', 'grave_mound', 'coffin').filter(nearStart).length).toBeGreaterThanOrEqual(5);
    expect(ofKits('fence', 'fence_gate', 'fence_broken').filter(nearStart).length).toBeGreaterThanOrEqual(5);
    expect(ofKits('fence_gate').length).toBeGreaterThanOrEqual(1);
  });

  it('frames the moon at the far end: no building blocks it from the street', () => {
    const blockers = entries
      .filter((e) => getKitEntry(e.kit).category === 'building')
      .map((e) => {
        const fp = entryFootprint(e);
        return new Box3(new Vector3(fp.minX, fp.minY, fp.minZ), new Vector3(fp.maxX, fp.maxY, fp.maxZ));
      });
    const { moonElevationDeg: el, moonAzimuthDeg: az, moonRadiusDeg: r } = DEFAULT_SKY_SETTINGS;
    // Disc center and its left, right and bottom edges.
    const directions = [skyDirection(el, az), skyDirection(el, az - r), skyDirection(el, az + r), skyDirection(el - r, az)];
    const ray = new Ray();
    for (const z of [SPAWN[2], 10, 0]) {
      for (const direction of directions) {
        ray.set(new Vector3(0, SPAWN[1], z), direction);
        const hit = blockers.find((box) => ray.intersectsBox(box));
        expect(hit, `moon blocked from z ${z}`).toBeUndefined();
      }
    }
  });

  it('keeps the shadow area around the whole street', () => {
    const area = layoutBounds(entries);
    expect(area.containsBox(new Box3(new Vector3(floor.minX, 0, floor.minZ), new Vector3(floor.maxX, 9, floor.maxZ)))).toBe(true);
    for (const entry of entries) {
      const fp = entryFootprint(entry);
      expect(area.containsBox(new Box3(new Vector3(fp.minX, fp.minY, fp.minZ), new Vector3(fp.maxX, fp.maxY, fp.maxZ)))).toBe(true);
    }
  });

  it('repeats a small set of kits, so instancing keeps the draw calls low', () => {
    const groups = groupByKit(entries);
    expect(entries.length).toBeGreaterThan(1000);
    expect(groups.size).toBeLessThanOrEqual(26);
  });
});
