// Zone 2, Market Street (design 6.2): the look test street (`STREET_LAYOUT`, unchanged) as a zone world.
// Everything here is data on top of `street.layout.ts`; the street itself is not touched.
import type { Vec3 } from './layout';
import {
  SIDEWALK_TOP,
  SPAWN,
  STREET_COBBLES,
  STREET_LAYOUT,
  STREET_LAYOUT_BOUNDS,
  STREET_SCROLL_ANCHOR,
  STREET_WALK_BOUNDS,
  STREET_WISP_AREA,
  walkHeight,
} from './street.layout';
import type { ZoneWorldDef } from './zoneWorlds';

/**
 * Where the three mechanics of the non wisp types stand, 8 m ahead of the spawn and level with the wisp
 * area. Only one mechanic shows at a time, so they share the clear lane of the street: the candle row and
 * the spirit chains in the middle, the rune altar toward the right curb (the clutter along each curb
 * starts 1.85 m from the center line, so the altar stays inside the lane).
 */
export const MARKET_STATION_ANCHORS: ZoneWorldDef['stationAnchors'] = {
  runeAltar: [1.2, 0, SPAWN[2] - 8],
  candleRow: [0, 0, SPAWN[2] - 8],
  spiritChains: [0, 0, SPAWN[2] - 8],
};

/**
 * Where skeletons come from (requirement 10): the far end of the street, mid street, and the near end past
 * the first houses. Every point is on the cobbles in the clear lane, 12 m or more from the spawn, so the
 * director never has to skip them while the player stands at the start.
 */
export const MARKET_SKELETON_SPAWNS: readonly Vec3[] = [
  [-1.5, 0, -18],
  [1.5, 0, -18],
  [0, 0, -12],
  [0, 0, 4],
];

/**
 * The street lamps (requirement 26.10), alternating sides on the raised sidewalk just past the curb, 5 to 10 m
 * apart, so none is more than 12 m from the next along the walk (z 20 to -20) and the walk ends 11 m past the last.
 * Four is the most the street can hold: its wall lanterns, candles and jack o' lantern glows already use 28 of the
 * 32 ground pools of the shader (`MAX_LIGHT_POOLS`), and a fifth lamp would push the last glow pool out. Each lamp
 * stands clear of the wall lantern brackets, the doorsteps and the curb clutter (checked in `streetLamps.test.ts`),
 * and its arm reaches over the cobbles toward the center line. They start unlit and light when the zone is completed.
 */
export const MARKET_STREET_LAMPS: readonly Vec3[] = [
  [-3.5, SIDEWALK_TOP, 11],
  [3.5, SIDEWALK_TOP, 3],
  [-3.5, SIDEWALK_TOP, -4],
  [3.5, SIDEWALK_TOP, -9],
];

/** The Market Street world (Zone 2): wisp area mid street, stations in the lane, skeletons from both ends. */
export const MARKET_STREET_WORLD: ZoneWorldDef = {
  zone: 'marketStreet',
  layout: STREET_LAYOUT,
  layoutBounds: STREET_LAYOUT_BOUNDS,
  walkBounds: STREET_WALK_BOUNDS,
  groundHeight: (x) => walkHeight(x),
  cobbles: STREET_COBBLES,
  // Just inside the graveyard gate, looking down the street toward the moon.
  spawn: { x: SPAWN[0], z: SPAWN[2], yaw: 0 },
  wispArea: STREET_WISP_AREA,
  stationAnchors: MARKET_STATION_ANCHORS,
  scrollAnchor: STREET_SCROLL_ANCHOR,
  skeletonSpawns: MARKET_SKELETON_SPAWNS,
  streetLamps: MARKET_STREET_LAMPS,
};
