import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../entities/playerMath';
import { bellMouthY, BELL_MOUTH_RADIUS } from './bells';
import {
  ARCH_APEX,
  ARCH_OPENING,
  ARCH_SCALE,
  BELLTOWER_BELLS,
  BELLTOWER_CANDLES,
  BELLTOWER_LAYOUT,
  BELLTOWER_LAYOUT_BOUNDS,
  BELLTOWER_SPAWN,
  BELLTOWER_STAIR_HEADS,
  BELLTOWER_WALK_BOUNDS as walk,
  HALL_HALF_WIDTH,
  LANDING_Y,
  LANDING_Z,
  STAIR_INNER_X,
  TOWER_ARCHES,
  TOWER_FRONT_Z,
  WALL_THICK,
  WARDEN_POST,
  type ArchDef,
} from './belltower.layout';
import { isSolidKit } from './colliders';
import { entryFootprint, findEmptyFloor, parseLayout } from './layout';
import { lightAnchors } from './SceneBuilder';

const entries = parseLayout(BELLTOWER_LAYOUT, BELLTOWER_LAYOUT_BOUNDS);
const count = (kit: string): number => entries.filter((e) => e.kit === kit).length;
const inWalk = (x: number, z: number): boolean => x >= walk.minX && x <= walk.maxX && z >= walk.minZ && z <= walk.maxZ;

/** Distance along the wall (`along`) and out of the hall through the wall (`depth`, 0 at the inner face) of a point. */
function wallFrame(arch: ArchDef, x: number, z: number): { along: number; depth: number } {
  const dx = x - arch.x;
  const dz = z - arch.z;
  // `along` runs along the wall's +Z or +X axis, `depth` counts into the wall (against the inner normal).
  return { along: arch.nx !== 0 ? dz : dx, depth: -(dx * arch.nx + dz * arch.nz) };
}

/** Half width of an arch's opening at a height over its floor (the curve is a circle of 3.15 m round 0.45 m). */
function openingHalfWidth(height: number): number {
  const r = 0.7 * ARCH_SCALE;
  const dy = height - 0.1 * ARCH_SCALE;
  return dy >= r ? 0 : Math.sqrt(r * r - dy * dy);
}

describe('Bell Tower layout', () => {
  it('passes parseLayout with its own bounds', () => {
    expect(entries).toHaveLength(BELLTOWER_LAYOUT.length);
  });

  it('is a stone hall of arches, pillars, a landing with two flights of stairs, benches and candles', () => {
    // Three arches per side wall, one behind the spawn and one behind the landing, two modules each.
    expect(TOWER_ARCHES).toHaveLength(8);
    expect(count('tower_arch_top')).toBe(16);
    expect(count('tower_stairs')).toBe(10);
    expect(count('tower_pillar')).toBe(8);
    expect(count('candle_cluster')).toBe(BELLTOWER_CANDLES.length);
    expect(count('crypt_altar')).toBeGreaterThanOrEqual(5);
  });

  it('builds each arch from two half arch modules, turned half way round, lying in the wall plane around the arch middle', () => {
    for (const arch of TOWER_ARCHES) {
      const modules = entries.filter((e) => {
        if (e.kit !== 'tower_arch_top') return false;
        const { along, depth } = wallFrame(arch, e.pos[0], e.pos[2]);
        // Pivots lie within a module of the arch's middle and are turned to the arch's wall (a turn of 0 or half way round).
        const turn = (((e.rotY - Math.atan2(-arch.nz, arch.nx)) % Math.PI) + Math.PI) % Math.PI;
        const facing = Math.min(turn, Math.PI - turn) < 0.01;
        return facing && Math.abs(along) < ARCH_SCALE && Math.abs(depth) < ARCH_SCALE && Math.abs(e.pos[1] - arch.y) < 0.001;
      });
      expect(modules, `arch at ${arch.x}, ${arch.z}`).toHaveLength(2);
      const turn = Math.abs(modules[0]!.rotY - modules[1]!.rotY) % (2 * Math.PI);
      expect(turn).toBeCloseTo(Math.PI, 2);
      // Together the two slabs cover 2 modules along the wall, centered on the arch, and sit 0.45 m behind its inner face.
      let minAlong = Infinity;
      let maxAlong = -Infinity;
      let minDepth = Infinity;
      let maxDepth = -Infinity;
      for (const m of modules) {
        const fp = entryFootprint(m);
        for (const [x, z] of [
          [fp.minX, fp.minZ],
          [fp.maxX, fp.maxZ],
        ] as const) {
          const f = wallFrame(arch, x, z);
          minAlong = Math.min(minAlong, f.along);
          maxAlong = Math.max(maxAlong, f.along);
          minDepth = Math.min(minDepth, f.depth);
          maxDepth = Math.max(maxDepth, f.depth);
        }
      }
      expect(minAlong).toBeCloseTo(-ARCH_SCALE, 2);
      expect(maxAlong).toBeCloseTo(ARCH_SCALE, 2);
      expect(minDepth).toBeCloseTo(0, 2);
      expect(maxDepth).toBeCloseTo(WALL_THICK, 2);
    }
  });

  it('closes the hall: arches stand on both side walls, behind the spawn and behind the landing', () => {
    expect(TOWER_ARCHES.filter((a) => a.x === -HALL_HALF_WIDTH)).toHaveLength(3);
    expect(TOWER_ARCHES.filter((a) => a.x === HALL_HALF_WIDTH)).toHaveLength(3);
    expect(TOWER_ARCHES.filter((a) => a.z === TOWER_FRONT_Z)).toHaveLength(1);
    expect(TOWER_ARCHES.filter((a) => a.z > BELLTOWER_SPAWN[2])).toHaveLength(1);
  });

  it('hangs 2 or 3 bells in the arches, each inside its opening, with the side bells above head height', () => {
    expect(BELLTOWER_BELLS.length).toBeGreaterThanOrEqual(2);
    expect(BELLTOWER_BELLS.length).toBeLessThanOrEqual(3);
    for (const bell of BELLTOWER_BELLS) {
      const arch = TOWER_ARCHES.find((a) => {
        const f = wallFrame(a, bell.x, bell.z);
        return Math.abs(f.along) < 0.01 && f.depth > 0 && f.depth < WALL_THICK;
      });
      expect(arch, bell.id).toBeDefined();
      const mouth = bellMouthY(bell) - arch!.y;
      // The beam is under the apex, the bell's lip is wide enough for its mouth to clear the opening.
      expect(bell.y - arch!.y, bell.id).toBeLessThan(ARCH_APEX);
      expect(openingHalfWidth(mouth), bell.id).toBeGreaterThan(BELL_MOUTH_RADIUS * bell.scale);
      expect(openingHalfWidth(bell.y - arch!.y), bell.id).toBeGreaterThan(0.5);
      if (bell.id !== 'far') expect(mouth, bell.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('puts the warden on the landing, with a flight of stairs at each wall reaching its top and the walk in between', () => {
    expect(WARDEN_POST[1]).toBeCloseTo(LANDING_Y, 5);
    expect(WARDEN_POST[2]).toBeLessThan(LANDING_Z);
    expect(WARDEN_POST[2]).toBeGreaterThan(TOWER_FRONT_Z);
    expect(Math.abs(WARDEN_POST[0])).toBeLessThan(STAIR_INNER_X);
    for (const stair of entries.filter((e) => e.kit === 'tower_stairs')) {
      const fp = entryFootprint(stair);
      expect(fp.maxY).toBeCloseTo(LANDING_Y, 2);
      expect(fp.minZ).toBeCloseTo(LANDING_Z, 2);
      expect(Math.min(Math.abs(fp.minX), Math.abs(fp.maxX))).toBeGreaterThanOrEqual(STAIR_INNER_X - 0.01);
      expect(Math.max(Math.abs(fp.minX), Math.abs(fp.maxX))).toBeLessThanOrEqual(HALL_HALF_WIDTH + 0.01);
    }
    // The landing's top: slabs at LANDING_Y from its front face to the far wall.
    const tops = entries.filter((e) => e.kit === 'cobble_road' && Math.abs(entryFootprint(e).maxY - LANDING_Y) < 0.01);
    expect(tops.length).toBeGreaterThanOrEqual(6);
    expect(Math.max(...tops.map((e) => entryFootprint(e).maxZ))).toBeGreaterThanOrEqual(LANDING_Z - 0.01);
    expect(Math.min(...tops.map((e) => entryFootprint(e).minZ))).toBeLessThanOrEqual(TOWER_FRONT_Z + 0.01);
  });

  it('spawns the player inside the walk bounds, at the back of the hall, looking at the landing', () => {
    expect(inWalk(BELLTOWER_SPAWN[0], BELLTOWER_SPAWN[2])).toBe(true);
    expect(BELLTOWER_SPAWN[0] - PLAYER_RADIUS).toBeGreaterThan(walk.minX);
    expect(BELLTOWER_SPAWN[2]).toBeGreaterThan(LANDING_Z + 15);
  });

  it('puts a stair head at the foot of each flight, in the clear and 8 m or more from the spawn', () => {
    expect(BELLTOWER_STAIR_HEADS).toHaveLength(2);
    const solids = entries.filter((e) => isSolidKit(e.kit) && entryFootprint(e).minY < 1).map(entryFootprint);
    for (const [x, , z] of BELLTOWER_STAIR_HEADS) {
      expect(inWalk(x, z)).toBe(true);
      expect(Math.hypot(x - BELLTOWER_SPAWN[0], z - BELLTOWER_SPAWN[2])).toBeGreaterThanOrEqual(8);
      // 0.4 m clear of every solid piece (a skeleton's radius).
      const hit = solids.find((fp) => fp.minX < x + 0.4 && fp.maxX > x - 0.4 && fp.minZ < z + 0.4 && fp.maxZ > z - 0.4);
      expect(hit, `stair head at ${x}, ${z}`).toBeUndefined();
    }
  });

  it('leaves no empty 4 by 4 m patch of walkable floor (requirement 12.9)', () => {
    expect(findEmptyFloor(entries, walk, { size: 4 })).toBeNull();
  });

  it('puts a candle light pool every 8 to 12 m, with no two closer than 8 m', () => {
    const lights = lightAnchors(entries);
    expect(lights).toHaveLength(BELLTOWER_CANDLES.length);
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

  it('keeps the opening of an arch wide enough for a skeleton to read through (sanity of the arch constants)', () => {
    expect(ARCH_OPENING).toBeCloseTo(2 * openingHalfWidth(0.1 * ARCH_SCALE), 5);
    expect(openingHalfWidth(ARCH_APEX)).toBeCloseTo(0, 5);
  });
});
