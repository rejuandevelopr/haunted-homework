// Where each zone presents its questions: the wisp area for the Answer Wisps and one station anchor for each of
// the other three mechanics (design 4, 6.1; requirement 9.10). Until every zone world exists, the look test street
// stands in for a zone that has none, with each zone's own wisp speed.
import { CRYPT_WISP_AREA } from '../level/crypt';
import { ALTAR_WALL_Z, CRYPT_STATIONS } from '../level/crypt.layout';
import type { Vec3 } from '../level/layout';
import { MARKET_STATION_ANCHORS } from '../level/marketStreet';
import { STREET_WISP_AREA } from '../level/street.layout';
import { ZONE_WORLDS } from '../level/zoneWorlds';
import type { StationId } from '../rules/crypt';
import { ZONES, type ZoneId } from '../rules/zones';
import type { PresentAnchor, StationAnchors } from './QuestionPresenter';

/**
 * The station anchors of `zone`: its world's, or the street's while the zone has no world. Every zone has
 * one anchor per mechanic, so any question type can appear in any zone, a fallback question included.
 */
export function stationAnchorsFor(zone: ZoneId): StationAnchors {
  return ZONE_WORLDS[zone]?.stationAnchors ?? MARKET_STATION_ANCHORS;
}

/**
 * True when the rune altar of `zone` is part of its layout, so the portable body stays hidden. That is the
 * Crypt, once its world exists (task 22 builds the altar into the layout). Everywhere else a small portable
 * altar stands at the station anchor.
 */
export function altarInLayoutFor(zone: ZoneId): boolean {
  return zone === 'crypt' && ZONE_WORLDS.crypt !== undefined;
}

/**
 * How far in front of the altar's cross wall a candle row or the spirit chains stand when a question of that
 * type is routed to the numeric altar (the altar's own plinth fills the space right in front of its keypad).
 * The match door uses the same 2.2 m.
 */
const ALTAR_SIDE_MECHANIC_OFFSET = 2.2;

/**
 * Where each mechanic stands when a Crypt question is presented at `station` (design 3.6, requirement 15.3):
 * the question keeps the mechanic of its own type, and that mechanic stands at the routed station. The order
 * and match doors take all three mechanics at their own anchor. The numeric altar takes the rune altar on its
 * built in keypad, and a candle row or the chains a little in front of it.
 */
export function cryptStationAnchors(station: StationId): StationAnchors {
  const here = CRYPT_STATIONS[station].anchor;
  if (station !== 'numericAltar') return { runeAltar: here, candleRow: here, spiritChains: here };
  const front: Vec3 = [here[0], here[1], ALTAR_WALL_Z + ALTAR_SIDE_MECHANIC_OFFSET];
  return { runeAltar: here, candleRow: front, spiritChains: front };
}

/** The present anchor of each Crypt station, built once: the Crypt's wisp area and speed, the station's mechanics. */
export const CRYPT_PRESENT_ANCHORS: Readonly<Record<StationId, PresentAnchor>> = {
  orderDoor: cryptPresentAnchor('orderDoor'),
  matchDoor: cryptPresentAnchor('matchDoor'),
  numericAltar: cryptPresentAnchor('numericAltar'),
};

function cryptPresentAnchor(station: StationId): PresentAnchor {
  return {
    wispArea: CRYPT_WISP_AREA,
    wispMaxSpeed: ZONES[2].wispMaxSpeed,
    stations: cryptStationAnchors(station),
    // Only the numeric altar has its keypad built into the layout; at a door the rune altar stands portable.
    altarInLayout: station === 'numericAltar',
  };
}

/** One anchor per zone, in `ZONES` order: the wisp area and the stations of the same world. */
export const ZONE_PRESENT_ANCHORS: readonly PresentAnchor[] = ZONES.map((zone) => ({
  wispArea: ZONE_WORLDS[zone.id]?.wispArea ?? STREET_WISP_AREA,
  wispMaxSpeed: zone.wispMaxSpeed,
  stations: stationAnchorsFor(zone.id),
  altarInLayout: altarInLayoutFor(zone.id),
}));

/** The anchor of zone `zoneIndex` (clamped to the zones that exist). */
export function presentAnchorFor(zoneIndex: number): PresentAnchor {
  const last = ZONE_PRESENT_ANCHORS.length - 1;
  const i = zoneIndex <= 0 ? 0 : zoneIndex >= last ? last : Math.floor(zoneIndex);
  return ZONE_PRESENT_ANCHORS[i]!;
}
