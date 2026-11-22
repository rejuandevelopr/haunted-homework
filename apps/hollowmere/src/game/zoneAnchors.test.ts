import { describe, expect, it } from 'vitest';
import { CANDLE_SPACING } from '../entities/OrderCandles';
import { SPIRIT_HIT_RADIUS, spiritSpacing } from '../entities/MatchSpirits';
import { ZONE_WORLDS } from '../level/zoneWorlds';
import { ZONES } from '../rules/zones';
import { ZONE_PRESENT_ANCHORS, altarInLayoutFor, presentAnchorFor, stationAnchorsFor } from './zoneAnchors';

/** Rows this long fit between the walls of every zone that has a world (a pack mostly uses 3 to 6 items). */
const ROW_ITEMS_THAT_FIT = 6;

describe('zone station anchors', () => {
  it('gives every zone one anchor for each of the three mechanics, so any type can appear anywhere (9.10)', () => {
    for (const zone of ZONES) {
      const stations = stationAnchorsFor(zone.id);
      for (const name of ['runeAltar', 'candleRow', 'spiritChains'] as const) {
        expect(stations[name], zone.id + ' ' + name).toHaveLength(3);
        expect(stations[name].every(Number.isFinite), zone.id + ' ' + name).toBe(true);
      }
    }
    expect(ZONE_PRESENT_ANCHORS).toHaveLength(ZONES.length);
    ZONES.forEach((zone, i) => expect(presentAnchorFor(i).stations).toBe(stationAnchorsFor(zone.id)));
  });

  it('puts the portable altar outside the Crypt and the layout altar inside it', () => {
    for (const zone of ZONES) {
      // The Crypt altar is part of the layout once its world exists (task 22); until then it stands portable.
      expect(altarInLayoutFor(zone.id)).toBe(zone.id === 'crypt' && ZONE_WORLDS.crypt !== undefined);
    }
    expect(altarInLayoutFor('graveyardGate')).toBe(false);
    expect(altarInLayoutFor('marketStreet')).toBe(false);
  });

  it('keeps an altar, a candle row and a spirit row of up to 6 items inside the walk bounds of each zone world', () => {
    for (const [zone, def] of Object.entries(ZONE_WORLDS)) {
      const { minX, maxX, minZ, maxZ } = def.walkBounds;
      const stations = def.stationAnchors;
      for (const [name, anchor] of Object.entries(stations)) {
        expect(anchor[2], zone + ' ' + name).toBeGreaterThanOrEqual(minZ);
        expect(anchor[2], zone + ' ' + name).toBeLessThanOrEqual(maxZ);
      }
      const altarHalf = 0.75;
      expect(stations.runeAltar[0] - altarHalf, zone + ' altar').toBeGreaterThanOrEqual(minX);
      expect(stations.runeAltar[0] + altarHalf, zone + ' altar').toBeLessThanOrEqual(maxX);
      for (let n = 2; n <= ROW_ITEMS_THAT_FIT; n++) {
        const candleHalf = ((n - 1) / 2) * CANDLE_SPACING + CANDLE_SPACING / 2;
        const spiritHalf = ((n - 1) / 2) * spiritSpacing(n) + SPIRIT_HIT_RADIUS;
        expect(stations.candleRow[0] - candleHalf, zone + ' candles ' + n).toBeGreaterThanOrEqual(minX);
        expect(stations.candleRow[0] + candleHalf, zone + ' candles ' + n).toBeLessThanOrEqual(maxX);
        expect(stations.spiritChains[0] - spiritHalf, zone + ' spirits ' + n).toBeGreaterThanOrEqual(minX);
        expect(stations.spiritChains[0] + spiritHalf, zone + ' spirits ' + n).toBeLessThanOrEqual(maxX);
      }
    }
  });
});
