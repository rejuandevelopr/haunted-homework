import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../entities/playerMath';
import { ZONES } from '../rules/zones';
import { BELLTOWER_WORLD as def } from './belltower';
import {
  BELLTOWER_BELLS,
  BELLTOWER_LAYOUT,
  BELLTOWER_SPAWN,
  BELLTOWER_STAIR_HEADS,
  LANDING_Z,
  WARDEN_POST,
} from './belltower.layout';
import { isSolidKit } from './colliders';
import { entryFootprint, parseLayout } from './layout';
import { ZONE_WORLDS } from './zoneWorlds';

const entries = parseLayout(def.layout, def.layoutBounds);
const { walkBounds: walk } = def;
const inWalk = (x: number, z: number, margin = 0): boolean =>
  x >= walk.minX + margin && x <= walk.maxX - margin && z >= walk.minZ + margin && z <= walk.maxZ - margin;
/** Solid pieces that reach the floor: what a person or a mechanic standing on the floor could bump into. */
const solids = entries.filter((e) => isSolidKit(e.kit) && entryFootprint(e).minY < 1).map(entryFootprint);
const clearOfSolids = (x: number, z: number, radius: number): boolean =>
  !solids.some((fp) => fp.minX < x + radius && fp.maxX > x - radius && fp.minZ < z + radius && fp.maxZ > z - radius);

describe('Bell Tower zone world', () => {
  it('is the Zone 4 entry of ZONE_WORLDS and uses the bell tower layout', () => {
    expect(ZONE_WORLDS.bellTower).toBe(def);
    expect(def.zone).toBe('bellTower');
    expect(def.layout).toBe(BELLTOWER_LAYOUT);
    expect(entries).toHaveLength(def.layout.length);
  });

  it('spawns the player inside the walk bounds, on the floor, looking down the hall', () => {
    expect(def.spawn).toEqual({ x: BELLTOWER_SPAWN[0], z: BELLTOWER_SPAWN[2], yaw: 0 });
    expect(inWalk(def.spawn.x, def.spawn.z, PLAYER_RADIUS)).toBe(true);
    expect(def.groundHeight(def.spawn.x, def.spawn.z)).toBe(0);
  });

  it('keeps the warden post as the boss anchor, on the landing past the front of the walk', () => {
    expect(def.bossAnchor).toBe(WARDEN_POST);
    expect(def.bossAnchor![2]).toBeLessThan(LANDING_Z);
    expect(def.bossAnchor![2]).toBeLessThan(walk.minZ);
  });

  it('puts the three mechanics on the floor in front of the warden, inside the walk and clear of the solids', () => {
    const { runeAltar, candleRow, spiritChains } = def.stationAnchors;
    for (const [name, anchor] of Object.entries({ runeAltar, candleRow, spiritChains })) {
      const [x, y, z] = anchor;
      expect(inWalk(x, z), name).toBe(true);
      expect(y, name).toBe(def.groundHeight(x, z));
      // In front of the warden's landing, between the spawn and the warden, and within 2 m of the center line.
      expect(z, name).toBeLessThan(def.spawn.z);
      expect(z, name).toBeGreaterThan(def.bossAnchor![2]);
      expect(Math.abs(x), name).toBeLessThanOrEqual(2);
      expect(clearOfSolids(x, z, 0.5), name).toBe(true);
    }
    // The candle row and the spirit chains share the center line, as in the other zones.
    expect(candleRow).toEqual(spiritChains);
  });

  it('keeps the wisp area and the scroll in the hall, between the spawn and the stations', () => {
    const { wispArea: w } = def;
    expect(inWalk(w.x - w.halfWidth, w.z - w.halfDepth)).toBe(true);
    expect(inWalk(w.x + w.halfWidth, w.z + w.halfDepth)).toBe(true);
    expect(w.z - w.halfDepth).toBeGreaterThan(def.stationAnchors.candleRow[2]);
    expect(def.scrollAnchor[1]).toBeGreaterThan(w.y);
    expect(def.scrollAnchor[2]).toBeLessThan(w.z);
    expect(inWalk(def.scrollAnchor[0], def.scrollAnchor[2])).toBe(true);
  });

  it('starts skeletons at the stair heads, on the floor inside the walk bounds, clear of the solids and 8 m or more from the spawn', () => {
    expect(def.skeletonSpawns).toBe(BELLTOWER_STAIR_HEADS);
    expect(def.skeletonSpawns).toHaveLength(2);
    // One point per flight, on opposite sides of the walk.
    expect(Math.sign(def.skeletonSpawns[0]![0])).toBe(-Math.sign(def.skeletonSpawns[1]![0]));
    // At least the zone's cap, so the director can place every skeleton it may keep alive.
    expect(def.skeletonSpawns.length).toBeGreaterThanOrEqual(ZONES.find((zone) => zone.id === 'bellTower')!.skeletonCap);
    for (const [x, y, z] of def.skeletonSpawns) {
      expect(inWalk(x, z, PLAYER_RADIUS), `${x}, ${z}`).toBe(true);
      expect(y).toBe(def.groundHeight(x, z));
      expect(clearOfSolids(x, z, 0.4), `${x}, ${z}`).toBe(true);
      expect(Math.hypot(x - def.spawn.x, z - def.spawn.z), `${x}, ${z}`).toBeGreaterThanOrEqual(8);
    }
  });

  it('lists the bells of the layout, and has no doors, exit, Crypt stations or street lamps', () => {
    expect(def.bells).toBe(BELLTOWER_BELLS);
    expect(def.bells!.length).toBeGreaterThanOrEqual(2);
    expect(def.doors).toBeUndefined();
    expect(def.exit).toBeUndefined();
    expect(def.cryptStations).toBeUndefined();
    // Street lamps in every zone (requirement 26.10); they light with the sunrise at the victory (26.12).
    expect(def.streetLamps.length).toBeGreaterThan(0);
  });
});
