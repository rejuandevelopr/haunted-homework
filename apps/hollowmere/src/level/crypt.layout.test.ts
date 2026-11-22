import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../entities/playerMath';
import {
  ALTAR_Z,
  CRYPT_CANDLES,
  CRYPT_DOORS,
  CRYPT_EXIT,
  CRYPT_EXIT_Z,
  CRYPT_LAYOUT,
  CRYPT_LAYOUT_BOUNDS,
  CRYPT_SPAWN,
  CRYPT_STATIONS,
  CRYPT_STATION_ORDER,
  CRYPT_WALK_BOUNDS as walk,
  CRYPT_CEILING_Y,
  HALL_HALF_WIDTH,
} from './crypt.layout';
import { findEmptyFloor, parseLayout } from './layout';
import { lightAnchors } from './SceneBuilder';

const entries = parseLayout(CRYPT_LAYOUT, CRYPT_LAYOUT_BOUNDS);
const inWalk = (x: number, z: number): boolean => x >= walk.minX && x <= walk.maxX && z >= walk.minZ && z <= walk.maxZ;

describe('Crypt layout', () => {
  it('passes parseLayout with its own bounds', () => {
    expect(entries).toHaveLength(CRYPT_LAYOUT.length);
  });

  it('is a hall of crypt walls, pillars, an altar, tombs, coffins and candles', () => {
    const count = (...kits: string[]): number => entries.filter((e) => kits.includes(e.kit)).length;
    expect(count('crypt_wall', 'crypt_wall_column', 'crypt_wall_damaged')).toBeGreaterThanOrEqual(150);
    expect(count('crypt_pillar_large')).toBe(6);
    expect(count('crypt_altar')).toBeGreaterThanOrEqual(1 + 2 * 8);
    expect(count('coffin')).toBeGreaterThanOrEqual(4);
    expect(count('candle_cluster')).toBe(CRYPT_CANDLES.length);
    // A slab roof closes the hall: ground slabs at the ceiling height, over the whole walk.
    expect(entries.filter((e) => e.kit === 'cobble_road' && e.pos[1] >= CRYPT_CEILING_Y).length).toBeGreaterThan(50);
  });

  it('puts the order door, the match door and the altar on one path from the spawn to the exit door', () => {
    expect(CRYPT_STATION_ORDER).toEqual(['orderDoor', 'matchDoor', 'numericAltar']);
    const zs = CRYPT_STATION_ORDER.map((name) => CRYPT_STATIONS[name].anchor[2]);
    expect(zs[0]).toBeLessThan(CRYPT_SPAWN[2]);
    expect(zs[1]).toBeLessThan(zs[0]!);
    expect(zs[2]).toBeLessThan(zs[1]!);
    expect(zs[2]).toBeGreaterThan(CRYPT_EXIT_Z);
    for (const name of CRYPT_STATION_ORDER) {
      const { anchor, door } = CRYPT_STATIONS[name];
      expect(inWalk(anchor[0], anchor[2]), name).toBe(true);
      expect(anchor[1], name).toBe(0);
      expect(door[2], name).toBeGreaterThan(CRYPT_EXIT_Z);
    }
    expect(CRYPT_EXIT[2]).toBeGreaterThan(CRYPT_EXIT_Z);
    // The altar is part of the layout: a stone plinth stands at its anchor.
    expect(entries.some((e) => e.kit === 'crypt_altar' && Math.hypot(e.pos[0], e.pos[2] - ALTAR_Z) < 1)).toBe(true);
  });

  it('places a door slab for the order door, the match door and the exit, each on a wall piece of the layout', () => {
    expect(CRYPT_DOORS.map((d) => d.id)).toEqual(['orderDoor', 'matchDoor', 'exit']);
    for (const door of CRYPT_DOORS) {
      expect(Math.abs(door.x) + door.width / 2, door.id).toBeLessThan(HALL_HALF_WIDTH);
      // The opening stands on a wall: a wall piece on the door's face, 1 m either side of its middle.
      const wall = entries.filter(
        (e) => e.kit === 'crypt_wall' && Math.abs(e.pos[2] - door.z) < 1 && Math.abs(e.pos[0] - door.x) < 2,
      );
      expect(wall.length, door.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('leaves the aisles at both sides of each cross wall open, so a closed door never blocks the walk', () => {
    for (const door of CRYPT_DOORS.filter((d) => d.id !== 'exit')) {
      const blockers = entries.filter(
        (e) => e.kit.startsWith('crypt_wall') && Math.abs(e.pos[2] - door.z) < 1 && Math.abs(e.pos[0]) > 3.2 && Math.abs(e.pos[0]) < 4.5,
      );
      expect(blockers, door.id).toHaveLength(0);
    }
  });

  it('spawns the player inside the walk bounds, at the back of the hall', () => {
    expect(inWalk(CRYPT_SPAWN[0], CRYPT_SPAWN[2])).toBe(true);
    expect(CRYPT_SPAWN[0] - PLAYER_RADIUS).toBeGreaterThan(walk.minX);
    expect(CRYPT_SPAWN[2]).toBeGreaterThan(CRYPT_STATIONS.orderDoor.anchor[2]);
  });

  it('leaves no empty 4 by 4 m patch of walkable floor (requirement 15.7)', () => {
    expect(findEmptyFloor(entries, walk, { size: 4 })).toBeNull();
  });

  it('puts a candle light pool every 8 to 12 m, with no two closer than 8 m', () => {
    const lights = lightAnchors(entries);
    expect(lights).toHaveLength(CRYPT_CANDLES.length);
    lights.forEach((a, i) => {
      const gaps = lights.filter((_, j) => j !== i).map((b) => Math.hypot(a.x - b.x, a.z - b.z));
      expect(Math.min(...gaps), `light at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`).toBeGreaterThanOrEqual(8);
      expect(Math.min(...gaps), `light at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`).toBeLessThanOrEqual(12);
    });
  });

  // Property: every walkable spot is within 8.5 m of a candle light pool.
  it('keeps every walkable spot within 8.5 m of a light pool', () => {
    const lights = lightAnchors(entries);
    fc.assert(
      fc.property(fc.double({ min: walk.minX, max: walk.maxX, noNaN: true }), fc.double({ min: walk.minZ, max: walk.maxZ, noNaN: true }), (x, z) => {
        return Math.min(...lights.map((p) => Math.hypot(p.x - x, p.z - z))) <= 8.5;
      }),
      { numRuns: 300 },
    );
  });
});
