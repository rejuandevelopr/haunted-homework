// Zone 1, Graveyard Gate (design 6.2): the fenced yard of `graveyard.layout.ts` as a zone world. The yard has
// no skeletons (requirement 13.4), so it has no skeleton spawns, and its floor is flat.
import {
  GATE_Z,
  GRAVEYARD_LAYOUT,
  GRAVEYARD_LAYOUT_BOUNDS,
  GRAVEYARD_SCROLL_ANCHOR,
  GRAVEYARD_SPAWN,
  GRAVEYARD_WALK_BOUNDS,
  GRAVEYARD_WISP_AREA,
  RADIO_GRAVE,
  RADIO_GRAVE_TOP,
} from './graveyard.layout';
import type { Vec3 } from './layout';
import type { RadioPlacement } from './radioProp';
import type { ZoneWorldDef } from './zoneWorlds';

/**
 * Where the three mechanics of the non wisp types would stand: in front of the gate. Zone 1 asks only
 * multiple choice questions, so these stay unused until a zone with puzzles; they are here to complete the
 * world definition.
 */
export const GRAVEYARD_STATION_ANCHORS: ZoneWorldDef['stationAnchors'] = {
  runeAltar: [1.2, 0, GATE_Z + 3.5],
  candleRow: [0, 0, GATE_Z + 3.5],
  spiritChains: [0, 0, GATE_Z + 3.5],
};

/**
 * Mortimer's radio: on the coffin slab of the radio grave, turned toward the spawn so its dial and speaker
 * face the player.
 */
export const GRAVEYARD_RADIO: RadioPlacement = {
  x: RADIO_GRAVE.x,
  y: RADIO_GRAVE_TOP,
  z: RADIO_GRAVE.z,
  rotY: Math.atan2(GRAVEYARD_SPAWN[0] - RADIO_GRAVE.x, GRAVEYARD_SPAWN[2] - RADIO_GRAVE.z),
  // The concept shows the radio large in the lower left corner: 1.5 times life size, about 0.7 m wide.
  scale: 1.5,
};

/**
 * The yard's street lamps (requirement 26.10): three iron lamp posts in gaps between the graves, near the fences
 * on both sides of the walk, arms toward the middle. They start unlit and light when the zone is completed.
 */
export const GRAVEYARD_LAMPS: readonly Vec3[] = [
  [-7.5, 0, 29],
  [6.5, 0, 25],
  [-5.5, 0, 32],
];

/** The Graveyard Gate world (Zone 1): wisp area between the graves, the gate ahead, no skeletons. */
export const GRAVEYARD_GATE_WORLD: ZoneWorldDef = {
  zone: 'graveyardGate',
  layout: GRAVEYARD_LAYOUT,
  layoutBounds: GRAVEYARD_LAYOUT_BOUNDS,
  walkBounds: GRAVEYARD_WALK_BOUNDS,
  groundHeight: () => 0,
  spawn: { x: GRAVEYARD_SPAWN[0], z: GRAVEYARD_SPAWN[2], yaw: 0 },
  wispArea: GRAVEYARD_WISP_AREA,
  stationAnchors: GRAVEYARD_STATION_ANCHORS,
  scrollAnchor: GRAVEYARD_SCROLL_ANCHOR,
  skeletonSpawns: [],
  streetLamps: GRAVEYARD_LAMPS,
  radio: GRAVEYARD_RADIO,
};
