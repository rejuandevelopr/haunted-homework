// Zone 4, the Bell Tower (design 6.2): the moonlit tower top of `belltower.layout.ts` as a zone world. Everything
// here is data on top of the layout: where the player starts, where the Pumpkin Warden stands, where the three
// non wisp mechanics stand in front of him and where skeletons come from.
import {
  BELLTOWER_BELLS,
  BELLTOWER_FLOOR_Y,
  BELLTOWER_LAYOUT,
  BELLTOWER_LAYOUT_BOUNDS,
  BELLTOWER_SPAWN,
  BELLTOWER_STAIR_HEADS,
  BELLTOWER_WALK_BOUNDS,
  WARDEN_POST,
} from './belltower.layout';
import type { Vec3 } from './layout';
import type { ZoneWorldDef } from './zoneWorlds';

/**
 * Where the three mechanics of the non wisp types stand: on the floor in front of the warden's landing, on the
 * center line. The stone benches and pumpkins of the walk stand at x = ±2.4, so about ±2 m around the line are
 * free. The rune altar stands 1.2 m to the right of the line, as in the other street zones, so the candle row and
 * the spirit chains keep the line to themselves.
 */
export const BELLTOWER_STATION_ANCHORS: ZoneWorldDef['stationAnchors'] = {
  runeAltar: [1.2, BELLTOWER_FLOOR_Y, -3.5],
  candleRow: [0, BELLTOWER_FLOOR_Y, -3.5],
  spiritChains: [0, BELLTOWER_FLOOR_Y, -3.5],
};

/** Where the answer wisps drift when a multiple choice question lands here: 7 m ahead of the spawn, as in the street zones. */
export const BELLTOWER_WISP_AREA = { x: 0, z: BELLTOWER_SPAWN[2] - 7, halfWidth: 3.9, halfDepth: 0.5, y: 1.6 } as const;

/** Center of the world parchment: high over the hall, past the wisps and short of the warden's landing. */
export const BELLTOWER_SCROLL_ANCHOR: Vec3 = [0, 4.6, BELLTOWER_SPAWN[2] - 14];

/**
 * The Bell Tower's street lamps (requirement 26.10): three lamp posts between the benches and the walls, arms
 * toward the walk. They start unlit and light when the Pumpkin Warden is defeated (requirement 26.12), with the
 * sunrise; the candle clusters of the tower stay lit at every time of day.
 */
export const BELLTOWER_LAMPS: readonly Vec3[] = [
  [-3.5, BELLTOWER_FLOOR_Y, 9],
  [3.5, BELLTOWER_FLOOR_Y, 5],
  [-3.5, BELLTOWER_FLOOR_Y, 1],
];

/** The Bell Tower world (Zone 4): one hall, the warden on his landing, skeletons coming down the two flights of stairs. */
export const BELLTOWER_WORLD: ZoneWorldDef = {
  zone: 'bellTower',
  layout: BELLTOWER_LAYOUT,
  layoutBounds: BELLTOWER_LAYOUT_BOUNDS,
  walkBounds: BELLTOWER_WALK_BOUNDS,
  groundHeight: () => BELLTOWER_FLOOR_Y,
  // At the back of the hall, looking down the walk toward the warden.
  spawn: { x: BELLTOWER_SPAWN[0], z: BELLTOWER_SPAWN[2], yaw: 0 },
  wispArea: BELLTOWER_WISP_AREA,
  stationAnchors: BELLTOWER_STATION_ANCHORS,
  bossAnchor: WARDEN_POST,
  scrollAnchor: BELLTOWER_SCROLL_ANCHOR,
  // The foot of each flight of stairs: the skeletons come down from the landing's sides.
  skeletonSpawns: BELLTOWER_STAIR_HEADS,
  streetLamps: BELLTOWER_LAMPS,
  bells: BELLTOWER_BELLS,
};
