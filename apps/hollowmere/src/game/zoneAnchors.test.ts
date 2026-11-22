import { describe, expect, it } from 'vitest';
import { CANDLE_SPACING } from '../entities/OrderCandles';
import { SPIRIT_HIT_RADIUS, spiritSpacing } from '../entities/MatchSpirits';
import { CRYPT_WISP_AREA } from '../level/crypt';
import { CRYPT_STATIONS } from '../level/crypt.layout';
import { ZONE_WORLDS } from '../level/zoneWorlds';
import { CRYPT_PATH } from '../rules/crypt';
import { ZONES } from '../rules/zones';
import {
  CRYPT_PRESENT_ANCHORS,
  ZONE_PRESENT_ANCHORS,
  altarInLayoutFor,
  cryptStationAnchors,
  presentAnchorFor,
  stationAnchorsFor,
} from './zoneAnchors';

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

  it('puts every Crypt mechanic at the station the question is routed to (15.3)', () => {
    const { minX, maxX, minZ, maxZ } = ZONE_WORLDS.crypt!.walkBounds;
    for (const station of CRYPT_PATH) {
      const anchor = CRYPT_PRESENT_ANCHORS[station];
      const here = CRYPT_STATIONS[station].anchor;
      expect(anchor.stations).toEqual(cryptStationAnchors(station));
      // The rune altar always stands at the station's own anchor, and only the numeric altar has a built in keypad.
      expect(anchor.stations.runeAltar).toEqual(here);
      expect(anchor.altarInLayout).toBe(station === 'numericAltar');
      expect(anchor.wispArea).toBe(CRYPT_WISP_AREA);
      expect(anchor.wispMaxSpeed).toBe(ZONES[2].wispMaxSpeed);
      for (const name of ['runeAltar', 'candleRow', 'spiritChains'] as const) {
        const [x, , z] = anchor.stations[name];
        expect(x, station + ' ' + name).toBeGreaterThanOrEqual(minX);
        expect(x, station + ' ' + name).toBeLessThanOrEqual(maxX);
        expect(z, station + ' ' + name).toBeGreaterThanOrEqual(minZ);
        expect(z, station + ' ' + name).toBeLessThanOrEqual(maxZ);
      }
    }
    // The doors take every mechanic at the door anchor. The altar keeps its own plinth free of candles and chains.
    expect(cryptStationAnchors('orderDoor').candleRow).toEqual(CRYPT_STATIONS.orderDoor.anchor);
    expect(cryptStationAnchors('matchDoor').spiritChains).toEqual(CRYPT_STATIONS.matchDoor.anchor);
    expect(cryptStationAnchors('numericAltar').candleRow[2]).toBeGreaterThan(CRYPT_STATIONS.numericAltar.anchor[2] + 1);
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
