import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../entities/playerMath';
import { findEmptyFloor, parseLayout } from './layout';
import { MARKET_SKELETON_SPAWNS, MARKET_STREET_WORLD as def } from './marketStreet';
import { lightAnchors } from './SceneBuilder';
import { SIDEWALK_TOP, STREET_COBBLES, STREET_LAYOUT } from './street.layout';
import { ZONE_WORLDS } from './zoneWorlds';

const entries = parseLayout(def.layout, def.layoutBounds);
const { walkBounds: walk } = def;
const inWalk = (x: number, z: number, margin = 0): boolean =>
  x >= walk.minX + margin && x <= walk.maxX - margin && z >= walk.minZ + margin && z <= walk.maxZ - margin;

describe('Market Street zone world', () => {
  it('is the Zone 2 entry of ZONE_WORLDS and reuses the existing street layout and cobbles', () => {
    expect(ZONE_WORLDS.marketStreet).toBe(def);
    expect(def.zone).toBe('marketStreet');
    expect(def.layout).toBe(STREET_LAYOUT);
    expect(def.cobbles).toBe(STREET_COBBLES);
  });

  it('passes parseLayout with its own bounds', () => {
    expect(entries).toHaveLength(def.layout.length);
  });

  it('leaves no empty 4 by 4 m patch of walkable floor', () => {
    expect(findEmptyFloor(entries, walk, { size: 4 })).toBeNull();
  });

  it('puts a light pool every 8 to 12 m along the street, with none more than 6 m from any step', () => {
    const zs = lightAnchors(entries)
      .map((p) => p.z)
      .sort((a, b) => b - a);
    for (let i = 1; i < zs.length; i += 1) {
      const gap = zs[i - 1]! - zs[i]!;
      expect(gap, `lights at z ${zs[i - 1]} and ${zs[i]}`).toBeGreaterThanOrEqual(8);
      expect(gap, `lights at z ${zs[i - 1]} and ${zs[i]}`).toBeLessThanOrEqual(12);
    }
    for (let z = walk.minZ; z <= walk.maxZ; z += 0.5) {
      expect(Math.min(...zs.map((p) => Math.abs(p - z))), `z ${z}`).toBeLessThanOrEqual(6);
    }
  });

  it('spawns the player inside the walk bounds, on the ground, looking down the street', () => {
    expect(inWalk(def.spawn.x, def.spawn.z, PLAYER_RADIUS)).toBe(true);
    expect(def.spawn.yaw).toBe(0);
    expect(def.groundHeight(def.spawn.x, def.spawn.z)).toBe(0);
  });

  it('keeps the wisp area, station anchors and scroll anchor over the walkable street', () => {
    const { wispArea: w } = def;
    expect(inWalk(w.x - w.halfWidth, w.z - w.halfDepth)).toBe(true);
    expect(inWalk(w.x + w.halfWidth, w.z + w.halfDepth)).toBe(true);
    for (const [name, anchor] of Object.entries(def.stationAnchors)) {
      expect(inWalk(anchor[0], anchor[2]), name).toBe(true);
      expect(anchor[1], name).toBe(def.groundHeight(anchor[0], anchor[2]));
    }
    expect(inWalk(def.scrollAnchor[0], def.scrollAnchor[2])).toBe(true);
    // High over the street, past the wisps (in front of the spawn).
    expect(def.scrollAnchor[1]).toBeGreaterThan(w.y);
    expect(def.scrollAnchor[2]).toBeLessThan(w.z);
  });

  it('starts skeletons inside the walk bounds, on the cobbles and at least 12 m from the spawn', () => {
    expect(def.skeletonSpawns).toBe(MARKET_SKELETON_SPAWNS);
    expect(def.skeletonSpawns.length).toBeGreaterThanOrEqual(3);
    for (const [x, y, z] of def.skeletonSpawns) {
      expect(inWalk(x, z, PLAYER_RADIUS), `${x}, ${z}`).toBe(true);
      expect(y).toBe(def.groundHeight(x, z));
      expect(Math.hypot(x - def.spawn.x, z - def.spawn.z), `${x}, ${z}`).toBeGreaterThanOrEqual(12);
    }
    // Both ends of the street: one spawn in the far half, one in the near half.
    expect(def.skeletonSpawns.some(([, , z]) => z < 0)).toBe(true);
    expect(def.skeletonSpawns.some(([, , z]) => z > 0)).toBe(true);
  });

  it('walks on the cobbles at 0 and on the raised sidewalk past the curb', () => {
    expect(def.groundHeight(0, 0)).toBe(0);
    expect(def.groundHeight(4, 0)).toBe(SIDEWALK_TOP);
    expect(def.groundHeight(-4, 0)).toBe(SIDEWALK_TOP);
  });
});
