// Where each zone presents its questions: the wisp area for the Answer Wisps and one station anchor for each of
// the other three mechanics (design 4, 6.1; requirement 9.10). Until every zone world exists, the look test street
// stands in for a zone that has none, with each zone's own wisp speed.
import { MARKET_STATION_ANCHORS } from '../level/marketStreet';
import { STREET_WISP_AREA } from '../level/street.layout';
import { ZONE_WORLDS } from '../level/zoneWorlds';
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
