import { describe, expect, it } from 'vitest';
import { Box3, Ray, Vector3 } from 'three';
import { DEFAULT_SKY_SETTINGS, skyDirection } from '../render/skySettings';
import { CURB_STONE, streetStones } from './cobbles';
import { COLLIDER_BOUNDS } from './colliders';
import { getKitEntry, type KitKey } from './kitRegistry';
import { facadeDetails } from './facadeDetails';
import { entryFootprint, entryMatrix, findEmptyFloor, groupByKit, parseLayout, type PlacedEntry } from './layout';
import { layoutBounds, lightAnchors } from './SceneBuilder';
import { WALL_LANTERN_KIT, bracketWall } from './wallLanterns';
import {
  CURB_TOP,
  FACADE_KITS,
  MODULE,
  SIDEWALK_TOP,
  SPAWN,
  STREET,
  STREET_COBBLES,
  STREET_LAYOUT,
  STREET_LAYOUT_BOUNDS,
  STREET_LENGTH,
  streetFaceX,
  walkHeight,
} from './street.layout';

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

  it('hangs its lanterns on the house walls: no lamp posts stand in the street', () => {
    expect(ofKits('lamp_post')).toHaveLength(0);
    const lanterns = ofKits(WALL_LANTERN_KIT);
    expect(lanterns.length).toBeGreaterThanOrEqual(4);
    for (const lantern of lanterns) {
      const found = bracketWall(lantern, entries);
      expect(found, `lantern at z ${lantern.pos[2]}`).not.toBeNull();
      expect(found!.wall.pos[1]).toBeLessThan(0.5);
      // Above the sidewalk, outside the curb.
      expect(Math.abs(lantern.pos[0])).toBeGreaterThan(STREET.curb);
    }
  });

  it('puts a wall lantern every 8 to 12 m, alternating sides, and a light pool within 6 m of every step', () => {
    const lanterns = [...ofKits(WALL_LANTERN_KIT)].sort((a, b) => b.pos[2] - a.pos[2]);
    for (let i = 1; i < lanterns.length; i += 1) {
      const gap = lanterns[i - 1]!.pos[2] - lanterns[i]!.pos[2];
      expect(gap).toBeGreaterThanOrEqual(8);
      expect(gap).toBeLessThanOrEqual(12);
      expect(Math.sign(lanterns[i]!.pos[0])).toBe(-Math.sign(lanterns[i - 1]!.pos[0]));
    }
    const pools = lightAnchors(entries).map((p) => p.z);
    for (let z = STREET.endZ; z <= STREET.startZ; z += 0.5) {
      expect(Math.min(...pools.map((p) => Math.abs(p - z))), `z ${z}`).toBeLessThanOrEqual(6);
    }
  });

  it('lines both sides with crooked houses whose upper floors jut out and lean toward the street', () => {
    /** World point on a wall's street face, at model height `y` (0 base, 1 top). */
    const facePoint = (e: PlacedEntry, y: number): Vector3 => new Vector3(streetFaceX(e.kit), y, 0).applyMatrix4(entryMatrix(e));
    const facades = ofKits(...FACADE_KITS).filter(
      // Facing the street: rotY 0 or pi (stored rounded to 3 decimals).
      (e) => inStreet(e.pos[2]) && Math.abs(Math.sin(e.rotY)) < 0.01 && Math.abs(e.pos[0]) < STREET.halfWidth + MODULE,
    );
    for (const side of [-1, 1]) {
      const sideWalls = facades.filter((e) => Math.sign(e.pos[0]) === side);
      const ground = sideWalls.filter((e) => Math.abs(e.pos[1]) < 0.5);
      const upper = sideWalls.filter((e) => e.pos[1] >= MODULE - 0.5);
      expect(ground.length).toBeGreaterThan(5);
      expect(upper.length).toBeGreaterThan(5);
      // Ground floor faces stand on the facade line.
      for (const wall of ground) expect(Math.abs(facePoint(wall, 0).x)).toBeCloseTo(STREET.halfWidth, 1);
      // Every upper story face starts at least 0.7 m closer to the center than the ground floor.
      for (const wall of upper) expect(Math.abs(facePoint(wall, 0).x)).toBeLessThan(STREET.halfWidth - 0.7);
      for (const wall of sideWalls) {
        // The top of every facade wall tips toward the street center by 4 to 6 degrees.
        const base = facePoint(wall, 0);
        const top = facePoint(wall, 1);
        const lean = Math.atan2(Math.abs(base.x) - Math.abs(top.x), top.y - base.y);
        expect(lean).toBeGreaterThan(0.065);
        expect(lean).toBeLessThan(0.105);
      }
    }
  });

  it('builds facades from half timbered plaster modules with shutters, paned windows and doors', () => {
    const facades = ofKits(...FACADE_KITS);
    for (const kit of FACADE_KITS) expect(ofKits(kit).length, kit).toBeGreaterThan(0);
    for (const wall of facades) expect(getKitEntry(wall.kit).remap).toBe('half-timber');
    // The old plank and arched door modules are gone from the houses.
    expect(ofKits('wall_wood', 'wall_wood_door', 'wall_wood_shutters', 'wall_wood_window')).toHaveLength(0);
  });

  it('gives every street door a plank leaf and a doorstep, and plain walls stone patches', () => {
    const doors = ofKits('wall_timber_door').filter((e) => Math.abs(e.pos[1]) < 0.5);
    const details = facadeDetails(entries);
    const count = (kind: string): number => details.filter((d) => d.kind === kind).length;
    expect(count('doorstep')).toBe(doors.length * 2);
    expect(count('door-back')).toBe(ofKits('wall_timber_door').length);
    expect(count('wall-stone')).toBeGreaterThan(10);
  });

  it('puts pumpkins on the doorstep of every street door', () => {
    const pumpkins = ofKits('pumpkin', 'pumpkin_jack', 'pumpkin_small');
    const doors = ofKits('wall_timber_door').filter((e) => e.pos[1] === 0 && inStreet(e.pos[2]));
    expect(doors.length).toBeGreaterThan(8);
    for (const door of doors) {
      const sameSide = (e: PlacedEntry): boolean => Math.sign(e.pos[0]) === Math.sign(door.pos[0]);
      const near = pumpkins.filter((p) => Math.abs(p.pos[2] - door.pos[2]) < 1.8 && sameSide(p));
      expect(near.some((p) => p.kit === 'pumpkin_jack'), `door at z ${door.pos[2]}`).toBe(true);
      // The wall lanterns hang overhead, so every door has room for both pumpkins.
      expect(near.length, `door at z ${door.pos[2]}`).toBeGreaterThanOrEqual(2);
    }
  });


  it('has fences and a few graves near the start', () => {
    const nearStart = (e: PlacedEntry): boolean => e.pos[2] >= STREET.startZ - 8;
    expect(ofKits('grave_cross', 'grave_round', 'grave_mound', 'coffin').filter(nearStart).length).toBeGreaterThanOrEqual(5);
    expect(ofKits('fence', 'fence_gate', 'fence_broken').filter(nearStart).length).toBeGreaterThanOrEqual(5);
    expect(ofKits('fence_gate').length).toBeGreaterThanOrEqual(1);
  });

  it('keeps stone crosses out of the street in front of the spawn (docs/concept/street.jpg)', () => {
    // On the cobbles, from the spawn to 8 m ahead, right of the center line.
    const ahead = ofKits('grave_cross').filter(
      (e) => e.pos[0] > 0 && Math.abs(e.pos[0]) < STREET.curb && e.pos[2] < SPAWN[2] && e.pos[2] > SPAWN[2] - 8,
    );
    expect(ahead).toHaveLength(0);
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
    // Plus over a thousand cobbles and curb stones built in code, in two instanced meshes.
    expect(entries.length + streetStones(STREET_COBBLES).length).toBeGreaterThan(1500);
    expect(groups.size).toBeLessThanOrEqual(26);
  });

  it('keeps props, lamp posts and doorsteps off the curb stones', () => {
    const inner = STREET.curb - CURB_STONE.gap;
    const outer = STREET.curb + CURB_STONE.width;
    const onCurb = (minX: number, maxX: number): boolean => (maxX > inner && minX < outer) || (minX < -inner && maxX > -outer);
    const corner = new Vector3();
    for (const e of entries) {
      const { category } = getKitEntry(e.kit);
      if (category === 'ground' || category === 'building') continue;
      if (e.pos[2] > STREET_COBBLES.fromZ + 1 || e.pos[2] < STREET_COBBLES.toZ - 1) continue;
      let fp = entryFootprint(e);
      // Only the lamp post's pole stands on the ground; its arm passes high over the curb.
      const pole = COLLIDER_BOUNDS[e.kit];
      if (pole) {
        const xs = [0, 1, 2, 3].map((i) => corner.set(i & 1 ? pole.max[0] : pole.min[0], 0, i & 2 ? pole.max[2] : pole.min[2]).applyMatrix4(entryMatrix(e)).x);
        fp = { ...fp, minX: Math.min(...xs), maxX: Math.max(...xs) };
      }
      if (fp.minY > CURB_TOP || fp.maxZ < STREET_COBBLES.toZ || fp.minZ > STREET_COBBLES.fromZ) continue;
      expect(onCurb(fp.minX, fp.maxX), `${e.kit} at ${e.pos.join(', ')}`).toBe(false);
    }
    for (const step of facadeDetails(entries).filter((d) => d.kind === 'doorstep')) {
      const box = new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5)).applyMatrix4(step.matrix);
      expect(onCurb(box.min.x, box.max.x)).toBe(false);
    }
  });

  it('raises the sidewalk above the cobbles and the curb above the sidewalk', () => {
    expect(walkHeight(0)).toBe(STREET_COBBLES.topY);
    expect(SIDEWALK_TOP).toBeGreaterThan(0.1);
    expect(CURB_TOP).toBeGreaterThan(SIDEWALK_TOP);
    expect(walkHeight(STREET.curb + 0.5)).toBe(SIDEWALK_TOP);
  });
});
