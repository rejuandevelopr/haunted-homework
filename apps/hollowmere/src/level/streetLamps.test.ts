import { describe, expect, it } from 'vitest';
import { MAX_LIGHT_POOLS } from '../render/lightPools';
import { LEVEL_ZONES } from '../rules/zones';
import { entryFootprint, parseLayout, type PlacedEntry } from './layout';
import { getKitEntry } from './kitRegistry';
import { glowPools, lightAnchors } from './SceneBuilder';
import { lampEntries, lampPools, lampYaw, LAMP_KIT } from './streetLamps';
import { ZONE_WORLDS } from './zoneWorlds';

/** Half the pole (0.25 m) plus a hand of room. */
const POLE_CLEARANCE = 0.4;

/** True when no layout entry that stands at the lamp's height overlaps the pole's square. */
function poleIsClear(entries: readonly PlacedEntry[], x: number, y: number, z: number): boolean {
  for (const entry of entries) {
    if (getKitEntry(entry.kit).category === 'ground') continue;
    const fp = entryFootprint(entry);
    if (fp.minY > y + 2.2 || fp.maxY < y) continue;
    const overlaps =
      fp.minX < x + POLE_CLEARANCE && fp.maxX > x - POLE_CLEARANCE && fp.minZ < z + POLE_CLEARANCE && fp.maxZ > z - POLE_CLEARANCE;
    if (overlaps) return false;
  }
  return true;
}

describe('lampYaw and lampEntries', () => {
  it('turns the arm (model +Z) toward the center line', () => {
    expect(lampYaw(-3.5)).toBeCloseTo(Math.PI / 2, 10);
    expect(lampYaw(3.5)).toBeCloseTo(-Math.PI / 2, 10);
    expect(lampYaw(0)).toBe(0);
    // Ry(t) turns +Z to (sin t, cos t): the arm of the lamp at x -3.5 reaches toward +x, the one at +3.5 toward -x.
    expect(Math.sin(lampYaw(-3.5))).toBe(1);
    expect(Math.sin(lampYaw(3.5))).toBe(-1);
  });

  it('makes one upright lamp post entry per position', () => {
    const entries = lampEntries([
      [-3.5, 0.125, 11],
      [3.5, 0.125, 3],
    ]);
    expect(entries.map((e) => e.kit)).toEqual([LAMP_KIT, LAMP_KIT]);
    expect(entries.map((e) => e.pos)).toEqual([
      [-3.5, 0.125, 11],
      [3.5, 0.125, 3],
    ]);
    expect(entries.every((e) => e.rotZ === 0 && e.scale === 1)).toBe(true);
  });

  it('starts every pool unlit under the flame', () => {
    const [pool] = lampPools(lampEntries([[-3.5, 0.125, 11]]));
    expect(pool!.strength).toBe(0);
    expect(pool!.x).toBeCloseTo(-2.5, 6);
    expect(pool!.z).toBeCloseTo(11, 6);
    expect(pool!.radius).toBeGreaterThan(2);
  });
});

describe('street lamps of the zone worlds (requirement 26.10)', () => {
  for (const zone of LEVEL_ZONES) {
    const def = ZONE_WORLDS[zone.id]!;
    const entries = parseLayout(def.layout, def.layoutBounds);

    describe(zone.name, () => {
      it('has street lamps, inside the walkable area', () => {
        expect(def.streetLamps.length).toBeGreaterThanOrEqual(2);
        const w = def.walkBounds;
        for (const [x, , z] of def.streetLamps) {
          expect(x).toBeGreaterThanOrEqual(w.minX);
          expect(x).toBeLessThanOrEqual(w.maxX);
          expect(z).toBeGreaterThanOrEqual(w.minZ);
          expect(z).toBeLessThanOrEqual(w.maxZ);
        }
      });

      it('stands each lamp on the floor and clear of every prop, wall and wall lantern', () => {
        for (const [x, y, z] of def.streetLamps) {
          expect(y).toBeCloseTo(def.groundHeight(x, z), 6);
          expect(poleIsClear(entries, x, y, z), `lamp at ${x}, ${z}`).toBe(true);
        }
      });

      it('keeps the lamp pools and the layout pools within the shader limit', () => {
        const total = lightAnchors(entries).length + def.streetLamps.length + glowPools(entries).length;
        expect(total).toBeLessThanOrEqual(MAX_LIGHT_POOLS);
      });
    });
  }

  it('places a Market Street lamp at least every 12 m along the walkable path', () => {
    const def = ZONE_WORLDS.marketStreet!;
    const zs = def.streetLamps.map((p) => p[2]).sort((a, b) => b - a);
    expect(zs[0]!).toBeGreaterThan(def.walkBounds.maxZ - 12);
    expect(zs[zs.length - 1]!).toBeLessThan(def.walkBounds.minZ + 12);
    for (let i = 1; i < zs.length; i++) expect(zs[i - 1]! - zs[i]!).toBeLessThanOrEqual(12);
  });

  it('keeps the wall lanterns, window candles and jack o lanterns in the layouts, not in the lamps', () => {
    // The lamps are no layout entries, so nothing of the layouts changes when they light.
    for (const zone of LEVEL_ZONES) {
      const def = ZONE_WORLDS[zone.id]!;
      expect(def.layout.some((e) => e.kit === LAMP_KIT)).toBe(false);
    }
  });
});
