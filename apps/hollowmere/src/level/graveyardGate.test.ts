import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../entities/playerMath';
import { GRAVEYARD_CANDLES, GRAVEYARD_LAYOUT, YARD_BACK_Z, YARD_HALF_WIDTH, GATE_Z } from './graveyard.layout';
import { GRAVEYARD_GATE_WORLD as def, GRAVEYARD_RADIO } from './graveyardGate';
import { entryFootprint, findEmptyFloor, parseLayout } from './layout';
import { lightAnchors } from './SceneBuilder';
import { ZONE_WORLDS } from './zoneWorlds';

const entries = parseLayout(def.layout, def.layoutBounds);
const { walkBounds: walk } = def;
const inWalk = (x: number, z: number, margin = 0): boolean =>
  x >= walk.minX + margin && x <= walk.maxX - margin && z >= walk.minZ + margin && z <= walk.maxZ - margin;

describe('Graveyard Gate zone world', () => {
  it('is the Zone 1 entry of ZONE_WORLDS and uses the graveyard layout', () => {
    expect(ZONE_WORLDS.graveyardGate).toBe(def);
    expect(def.zone).toBe('graveyardGate');
    expect(def.layout).toBe(GRAVEYARD_LAYOUT);
  });

  it('passes parseLayout with its own bounds', () => {
    expect(entries).toHaveLength(def.layout.length);
  });

  it('shows an iron gate and fence, bare trees and gravestones from the Kenney Graveyard Kit', () => {
    const count = (...kits: string[]): number => entries.filter((e) => kits.includes(e.kit)).length;
    expect(count('fence_gate')).toBeGreaterThanOrEqual(1);
    expect(count('fence', 'fence_broken')).toBeGreaterThanOrEqual(10);
    expect(count('fence_column')).toBe(2);
    expect(count('tree_trunk_long')).toBeGreaterThanOrEqual(30);
    expect(count('grave_cross', 'grave_round', 'grave_broken', 'grave_wide', 'grave_bevel')).toBeGreaterThanOrEqual(20);
  });

  it('puts the gate in the middle of the front fence, between the player and the moon', () => {
    // The street's plot fence outside the yard has a small gate of its own: look at the front fence only.
    const centerOf = (e: (typeof entries)[number]): [number, number] => {
      const fp = entryFootprint(e);
      return [(fp.minX + fp.maxX) / 2, (fp.minZ + fp.maxZ) / 2];
    };
    const gates = entries.filter((e) => e.kit === 'fence_gate' && Math.abs(centerOf(e)[1] - GATE_Z) < 1);
    expect(gates).toHaveLength(1);
    expect(Math.abs(centerOf(gates[0]!)[0])).toBeLessThan(0.5);
    // No tree stands in the lane over the gate that frames the moon.
    for (const tree of entries.filter((e) => e.kit === 'tree_trunk_long' && e.pos[1] < 0.1)) {
      expect(Math.abs(tree.pos[0]), `tree at ${tree.pos[0]}, ${tree.pos[2]}`).toBeGreaterThan(4);
    }
  });

  it('leaves no empty 4 by 4 m patch of walkable floor', () => {
    expect(findEmptyFloor(entries, walk, { size: 4 })).toBeNull();
  });

  it('puts a candle light pool every 8 to 12 m, with every walkable spot within 8.5 m of one', () => {
    const lights = lightAnchors(entries).filter((p) => p.z > GATE_Z && Math.abs(p.x) < YARD_HALF_WIDTH && p.z < YARD_BACK_Z);
    expect(lights.length).toBeGreaterThanOrEqual(GRAVEYARD_CANDLES.length + 1);
    // Every light has a neighbor 8 to 12 m away, and no two stand closer than 8 m.
    lights.forEach((a, i) => {
      const gaps = lights.filter((_, j) => j !== i).map((b) => Math.hypot(a.x - b.x, a.z - b.z));
      expect(Math.min(...gaps), `light at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`).toBeGreaterThanOrEqual(8);
      expect(Math.min(...gaps), `light at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`).toBeLessThanOrEqual(12);
    });
    for (let x = walk.minX; x <= walk.maxX; x += 0.5) {
      for (let z = walk.minZ; z <= walk.maxZ; z += 0.5) {
        const near = Math.min(...lights.map((p) => Math.hypot(p.x - x, p.z - z)));
        expect(near, `${x}, ${z}`).toBeLessThanOrEqual(8.5);
      }
    }
  });

  it('spawns the player inside the walk bounds, on the ground, looking at the gate', () => {
    expect(inWalk(def.spawn.x, def.spawn.z, PLAYER_RADIUS)).toBe(true);
    expect(def.spawn.yaw).toBe(0);
    expect(def.groundHeight(def.spawn.x, def.spawn.z)).toBe(0);
    expect(def.spawn.z).toBeGreaterThan(GATE_Z);
  });

  it('keeps the wisp area, station anchors and scroll anchor over the yard', () => {
    const { wispArea: w } = def;
    expect(inWalk(w.x - w.halfWidth, w.z - w.halfDepth)).toBe(true);
    expect(inWalk(w.x + w.halfWidth, w.z + w.halfDepth)).toBe(true);
    for (const [name, anchor] of Object.entries(def.stationAnchors)) {
      expect(inWalk(anchor[0], anchor[2]), name).toBe(true);
      expect(anchor[1], name).toBe(def.groundHeight(anchor[0], anchor[2]));
    }
    // The wisps stay between the player and the gate, and the parchment hangs high past them.
    expect(w.z).toBeLessThan(def.spawn.z);
    expect(w.z).toBeGreaterThan(GATE_Z);
    expect(def.scrollAnchor[1]).toBeGreaterThan(w.y);
    expect(def.scrollAnchor[2]).toBeLessThan(w.z);
  });

  it('has no skeleton spawns (requirement 13.4)', () => {
    expect(def.skeletonSpawns).toHaveLength(0);
  });

  it("stands Mortimer's radio on a grave slab, turned toward the spawn", () => {
    expect(def.radio).toBe(GRAVEYARD_RADIO);
    const slab = entries.find((e) => e.kit === 'coffin' && Math.hypot(e.pos[0] - GRAVEYARD_RADIO.x, e.pos[2] - GRAVEYARD_RADIO.z) < 0.5);
    expect(slab).toBeDefined();
    expect(GRAVEYARD_RADIO.y).toBeGreaterThan(0.3);
    // Its front (+Z turned by rotY) points at the spawn.
    const toSpawn = [def.spawn.x - GRAVEYARD_RADIO.x, def.spawn.z - GRAVEYARD_RADIO.z];
    const front = [Math.sin(GRAVEYARD_RADIO.rotY), Math.cos(GRAVEYARD_RADIO.rotY)];
    const dot = (front[0]! * toSpawn[0]! + front[1]! * toSpawn[1]!) / Math.hypot(toSpawn[0]!, toSpawn[1]!);
    expect(dot).toBeGreaterThan(0.99);
  });
});
