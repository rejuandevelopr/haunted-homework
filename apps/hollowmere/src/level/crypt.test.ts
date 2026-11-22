import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../entities/playerMath';
import { ZONES } from '../rules/zones';
import { CRYPT_SKELETON_SPAWNS, CRYPT_WORLD as def } from './crypt';
import { CRYPT_DOORS, CRYPT_EXIT, CRYPT_LAYOUT, CRYPT_SPAWN, CRYPT_STATIONS, CRYPT_STATION_ORDER } from './crypt.layout';
import { parseLayout } from './layout';
import { ZONE_WORLDS } from './zoneWorlds';

const entries = parseLayout(def.layout, def.layoutBounds);
const { walkBounds: walk } = def;
const inWalk = (x: number, z: number, margin = 0): boolean =>
  x >= walk.minX + margin && x <= walk.maxX - margin && z >= walk.minZ + margin && z <= walk.maxZ - margin;

describe('Crypt zone world', () => {
  it('is the Zone 3 entry of ZONE_WORLDS and uses the crypt layout', () => {
    expect(ZONE_WORLDS.crypt).toBe(def);
    expect(def.zone).toBe('crypt');
    expect(def.layout).toBe(CRYPT_LAYOUT);
    expect(entries).toHaveLength(def.layout.length);
  });

  it('spawns the player inside the walk bounds, on the floor, looking down the hall', () => {
    expect(def.spawn).toEqual({ x: CRYPT_SPAWN[0], z: CRYPT_SPAWN[2], yaw: 0 });
    expect(inWalk(def.spawn.x, def.spawn.z, PLAYER_RADIUS)).toBe(true);
    expect(def.groundHeight(def.spawn.x, def.spawn.z)).toBe(0);
  });

  it('lists the three stations in walking order, from the spawn toward the exit, with doors and exit on the definition', () => {
    expect(def.cryptStations).toBe(CRYPT_STATIONS);
    expect(Object.keys(def.cryptStations!).sort()).toEqual(['matchDoor', 'numericAltar', 'orderDoor']);
    expect(def.doors).toBe(CRYPT_DOORS);
    expect(def.exit).toBe(CRYPT_EXIT);
    const zs = CRYPT_STATION_ORDER.map((name) => def.cryptStations![name].anchor[2]);
    expect(zs[0]).toBeLessThan(def.spawn.z);
    expect(zs[1]).toBeLessThan(zs[0]!);
    expect(zs[2]).toBeLessThan(zs[1]!);
    expect(def.exit![2]).toBeLessThan(zs[2]!);
    for (const name of CRYPT_STATION_ORDER) {
      const { anchor } = def.cryptStations![name];
      expect(inWalk(anchor[0], anchor[2]), name).toBe(true);
      expect(anchor[1], name).toBe(def.groundHeight(anchor[0], anchor[2]));
    }
  });

  it('gives each non wisp mechanic the anchor of its own station, and keeps the wisp area and scroll in the nave', () => {
    expect(def.stationAnchors.candleRow).toBe(def.cryptStations!.orderDoor.anchor);
    expect(def.stationAnchors.spiritChains).toBe(def.cryptStations!.matchDoor.anchor);
    expect(def.stationAnchors.runeAltar).toBe(def.cryptStations!.numericAltar.anchor);
    const { wispArea: w } = def;
    expect(inWalk(w.x - w.halfWidth, w.z - w.halfDepth)).toBe(true);
    expect(inWalk(w.x + w.halfWidth, w.z + w.halfDepth)).toBe(true);
    // Short of the first station, so the wisps never drift into a cross wall.
    expect(w.z - w.halfDepth).toBeGreaterThan(def.cryptStations!.orderDoor.anchor[2]);
    expect(inWalk(def.scrollAnchor[0], def.scrollAnchor[2])).toBe(true);
    expect(def.scrollAnchor[1]).toBeGreaterThan(w.y);
    expect(def.scrollAnchor[2]).toBeLessThan(w.z);
  });

  it('starts skeletons inside the walk bounds, on the floor and at least 8 m from the spawn', () => {
    expect(def.skeletonSpawns).toBe(CRYPT_SKELETON_SPAWNS);
    // More points than the cap of 2, so the director can always find one away from the player.
    const cap = ZONES.find((zone) => zone.id === 'crypt')!.skeletonCap;
    expect(cap).toBe(2);
    expect(def.skeletonSpawns.length).toBeGreaterThan(cap);
    for (const [x, y, z] of def.skeletonSpawns) {
      expect(inWalk(x, z, PLAYER_RADIUS), `${x}, ${z}`).toBe(true);
      expect(y).toBe(def.groundHeight(x, z));
      expect(Math.hypot(x - def.spawn.x, z - def.spawn.z), `${x}, ${z}`).toBeGreaterThanOrEqual(8);
    }
  });

  it('keeps every skeleton spawn clear of the layout props and the tombs', () => {
    // No prop's footprint center within 0.9 m of a spawn point (a skeleton is about 0.5 m wide).
    for (const [x, , z] of def.skeletonSpawns) {
      const near = entries.filter(
        (e) => !e.kit.startsWith('cobble') && Math.hypot(e.pos[0] - x, e.pos[2] - z) < 0.9,
      );
      expect(near.map((e) => e.kit), `${x}, ${z}`).toEqual([]);
    }
  });
});
