// Where each zone presents its questions. Until the zone worlds exist (task 14, `ZoneWorldDef.wispArea`
// and `scrollAnchor`), the look test street stands in for every zone, with each zone's own wisp speed.
import { STREET_WISP_AREA } from '../level/street.layout';
import { ZONES } from '../rules/zones';
import type { PresentAnchor } from './QuestionPresenter';

/** One anchor per zone, in `ZONES` order. */
export const ZONE_PRESENT_ANCHORS: readonly PresentAnchor[] = ZONES.map((zone) => ({
  wispArea: STREET_WISP_AREA,
  wispMaxSpeed: zone.wispMaxSpeed,
}));

/** The anchor of zone `zoneIndex` (clamped to the zones that exist). */
export function presentAnchorFor(zoneIndex: number): PresentAnchor {
  const last = ZONE_PRESENT_ANCHORS.length - 1;
  const i = zoneIndex <= 0 ? 0 : zoneIndex >= last ? last : Math.floor(zoneIndex);
  return ZONE_PRESENT_ANCHORS[i]!;
}
