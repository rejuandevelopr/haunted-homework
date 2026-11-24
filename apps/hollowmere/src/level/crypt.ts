// Zone 3, The Crypt (design 6.2): the vaulted hall of `crypt.layout.ts` as a zone world. Everything here is
// data on top of the layout: where the player starts, where the three stations stand, where skeletons come from.
import {
  CRYPT_DOORS,
  CRYPT_EXIT,
  CRYPT_LAYOUT,
  CRYPT_LAYOUT_BOUNDS,
  CRYPT_SPAWN,
  CRYPT_STATIONS,
  CRYPT_WALK_BOUNDS,
  CRYPT_FLOOR_Y,
} from './crypt.layout';
import type { Vec3 } from './layout';
import type { ZoneWorldDef } from './zoneWorlds';

/**
 * Where the three mechanics of the non wisp types stand. The Crypt routes each question to one of its three
 * stations (design 3.6), so every mechanic has the anchor of its own station: the candle row in front of the
 * order door, the spirit chains in front of the match door and the rune altar at the numeric altar.
 */
export const CRYPT_STATION_ANCHORS: ZoneWorldDef['stationAnchors'] = {
  runeAltar: CRYPT_STATIONS.numericAltar.anchor,
  candleRow: CRYPT_STATIONS.orderDoor.anchor,
  spiritChains: CRYPT_STATIONS.matchDoor.anchor,
};

/**
 * Where the answer wisps drift when a multiple choice question lands in the Crypt (a question of any type can):
 * in the nave 7 m ahead of the spawn, short of the first cross wall. Same shape and size as the other zones.
 */
export const CRYPT_WISP_AREA = { x: 0, z: CRYPT_SPAWN[2] - 7, halfWidth: 3.9, halfDepth: 0.5, y: 1.6 } as const;

/** Center of the world parchment: high over the nave, in front of the first cross wall, past the wisps. */
export const CRYPT_SCROLL_ANCHOR: Vec3 = [0, 4.6, 20.2];

/**
 * Where skeletons come from (at most 2 at once in the Crypt, `ZONES`): the nave ahead of the spawn, the stretch
 * between the first two cross walls, the one between the last two, and the far end behind the altar. Every
 * point stands in the clear lane between the tombs and away from the debris, 8 m or more from the spawn.
 */
export const CRYPT_SKELETON_SPAWNS: readonly Vec3[] = [
  [-0.6, CRYPT_FLOOR_Y, 22],
  [0.6, CRYPT_FLOOR_Y, 10.2],
  [-0.7, CRYPT_FLOOR_Y, -5.5],
  [0.9, CRYPT_FLOOR_Y, -20],
];

/**
 * The Crypt's street lamps (requirement 26.10): iron lamp posts standing against the hall's side walls in the gaps
 * between the tombs, arms toward the nave. They start unlit and light when the zone is completed; the candle
 * clusters of the hall stay lit at every time of day.
 */
export const CRYPT_LAMPS: readonly Vec3[] = [
  [-4.5, CRYPT_FLOOR_Y, 30],
  [-4.5, CRYPT_FLOOR_Y, 16],
  [-4.5, CRYPT_FLOOR_Y, 0],
  [4.5, CRYPT_FLOOR_Y, -14],
];

/** The Crypt world (Zone 3): one hall, three stations in walking order, the exit door at the far end. */
export const CRYPT_WORLD: ZoneWorldDef = {
  zone: 'crypt',
  layout: CRYPT_LAYOUT,
  layoutBounds: CRYPT_LAYOUT_BOUNDS,
  walkBounds: CRYPT_WALK_BOUNDS,
  groundHeight: () => CRYPT_FLOOR_Y,
  // At the back of the hall, looking down the nave toward the first door.
  spawn: { x: CRYPT_SPAWN[0], z: CRYPT_SPAWN[2], yaw: 0 },
  wispArea: CRYPT_WISP_AREA,
  stationAnchors: CRYPT_STATION_ANCHORS,
  cryptStations: CRYPT_STATIONS,
  doors: CRYPT_DOORS,
  exit: CRYPT_EXIT,
  scrollAnchor: CRYPT_SCROLL_ANCHOR,
  skeletonSpawns: CRYPT_SKELETON_SPAWNS,
  streetLamps: CRYPT_LAMPS,
};
