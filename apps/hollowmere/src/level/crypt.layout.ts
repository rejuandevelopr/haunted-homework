import type { KitKey } from './kitRegistry';
import type { DoorPlacement } from './doorSlabs';
import type { LayoutBounds, LayoutEntry, Vec3 } from './layout';
import { entry, prop, rng } from './street.layout';

/**
 * Zone 3, The Crypt (docs/concept/zone3-crypt.jpg).
 *
 * A long vaulted stone hall, 12 m wide and 60 m long. The player starts at the back and walks toward -Z along
 * one path with three stations on it, each standing in front of a cross wall that reaches from the middle of
 * the hall to the ceiling:
 *   1. the order door (candle row) in the first cross wall,
 *   2. the match door (spirit chains) in the second one,
 *   3. the numeric altar (stone keypad) built into the third one,
 * and the exit door to the Bell Tower closes the far end wall. The cross walls leave an aisle at each side, so
 * a closed door never blocks the walk. Two rows of stone tombs line the nave, coffins and candle clusters line
 * the side walls, and the ceiling is a slab roof high over the hall.
 *
 * Coordinates: meters, +Y up, the same frame as the other zone layouts. The hall runs along Z and the player
 * looks down -Z (yaw 0). Every entry uses a kit key from kitRegistry.ts. The door slabs are code made
 * (doorSlabs.ts), so they are placements here, not layout entries.
 */

/** Inner half width of the hall: the side walls' inner faces stand at x = ±`HALL_HALF_WIDTH`. */
export const HALL_HALF_WIDTH = 6;
/** Inner face of the back wall (behind the spawn) and of the exit wall (the far end). */
export const CRYPT_BACK_Z = 34.5;
export const CRYPT_EXIT_Z = -25.5;

/** Player eye position at the start, at the back of the hall, looking down the nave. */
export const CRYPT_SPAWN: Vec3 = [0, 1.6, 30];

/** Where the player center may walk: the hall inside its walls. The controller keeps the capsule inside. */
export const CRYPT_WALK_BOUNDS = {
  minX: -HALL_HALF_WIDTH + 0.5,
  maxX: HALL_HALF_WIDTH - 0.5,
  minZ: CRYPT_EXIT_Z + 0.5,
  maxZ: CRYPT_BACK_Z - 0.5,
} as const;

/** Every entry must sit inside this box (the hall, its walls, its ceiling and the floor out past the walls). */
export const CRYPT_LAYOUT_BOUNDS: LayoutBounds = {
  min: [-12, -1, -34],
  max: [12, 12, 44],
};

/** The floor is flat: stone slabs at y 0, with every prop standing on it. */
export const CRYPT_FLOOR_Y = 0;

// ---------------------------------------------------------------------------
// Stations and doors
// ---------------------------------------------------------------------------

/** The three stations in walking order (the same names as `StationId` of `rules/crypt.ts`). */
export type CryptStationName = 'orderDoor' | 'matchDoor' | 'numericAltar';

/** Station order along the walk: from the spawn toward the exit. */
export const CRYPT_STATION_ORDER: readonly CryptStationName[] = ['orderDoor', 'matchDoor', 'numericAltar'];

/** Wall face of each cross wall that carries a station: the face toward the spawn (+Z side). */
export const ORDER_WALL_Z = 18;
export const MATCH_WALL_Z = 2;
/** The altar stands against its cross wall; the wall face is 0.5 m behind the keypad. */
export const ALTAR_Z = -12;
export const ALTAR_WALL_Z = ALTAR_Z - 0.5;

/** The openings of the doors and the size of the doorway slabs, in meters. */
export const STATION_DOOR_SIZE = { width: 2.4, height: 3.2 } as const;
export const EXIT_DOOR_SIZE = { width: 3.2, height: 4.2 } as const;

/** The two puzzle doors and the exit door, as `buildDoorSlab` placements. */
export const CRYPT_DOORS: readonly DoorPlacement[] = [
  { id: 'orderDoor', x: 0, z: ORDER_WALL_Z, rotY: 0, ...STATION_DOOR_SIZE },
  { id: 'matchDoor', x: 0, z: MATCH_WALL_Z, rotY: 0, ...STATION_DOOR_SIZE },
  { id: 'exit', x: 0, z: CRYPT_EXIT_Z, rotY: 0, ...EXIT_DOOR_SIZE },
];

/**
 * Where each station's mechanic stands (`anchor`, a ground point; the candle row and the spirit chains stand in
 * front of their door, the altar is built into the layout there) and the point that shows the station is open
 * (`door`: the middle of the door slab, or of the keypad for the altar).
 */
export const CRYPT_STATIONS: Readonly<Record<CryptStationName, { readonly anchor: Vec3; readonly door: Vec3 }>> = {
  orderDoor: { anchor: [0, 0, ORDER_WALL_Z + 2], door: [0, STATION_DOOR_SIZE.height / 2, ORDER_WALL_Z + 0.3] },
  matchDoor: { anchor: [0, 0, MATCH_WALL_Z + 2.2], door: [0, STATION_DOOR_SIZE.height / 2, MATCH_WALL_Z + 0.3] },
  numericAltar: { anchor: [0, 0, ALTAR_Z], door: [0, 1.25, ALTAR_Z] },
};

/** The exit door's center, and the point the player passes to leave for the Bell Tower. */
export const CRYPT_EXIT: Vec3 = [0, EXIT_DOOR_SIZE.height / 2, CRYPT_EXIT_Z + 0.3];

// ---------------------------------------------------------------------------
// Floor, ceiling and walls
// ---------------------------------------------------------------------------

/** Slab size: 3 m cells, like the other zones' base slabs. The slab model is 0.025 m thick per unit of scale. */
const SLAB_SCALE = 3;
const SLAB_THICK = 0.025 * SLAB_SCALE;

/** Wall piece size: 3 m wide, 2.175 m tall (the model is 0.725 m tall at scale 1), three courses to the ceiling. */
const WALL_SCALE = 3;
const COURSE_HEIGHT = 0.725 * WALL_SCALE;
const COURSES = 3;
/** Underside of the ceiling slabs. */
export const CRYPT_CEILING_Y = COURSE_HEIGHT * COURSES;

/** Stone slabs under the whole hall and a little way past its walls. */
function floorEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (let z = 36; z >= -27; z -= SLAB_SCALE) {
    for (let x = -7.5; x <= 7.5; x += SLAB_SCALE) out.push(entry('cobble_road', x, CRYPT_FLOOR_Y - SLAB_THICK, z, 0, SLAB_SCALE));
  }
  return out;
}

/** The slab roof, same cells as the floor. Its underside is at `CRYPT_CEILING_Y`. */
function ceilingEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (let z = 36; z >= -27; z -= SLAB_SCALE) {
    for (let x = -7.5; x <= 7.5; x += SLAB_SCALE) out.push(entry('cobble_road', x, CRYPT_CEILING_Y, z, 0, SLAB_SCALE));
  }
  return out;
}

/**
 * One wall piece whose inner face passes through (x, z) and looks along (nx, nz), a unit axis vector. The piece
 * is a thin slab behind its face (model z -0.5 to -0.3), so it moves 0.3 of its scale along the normal.
 */
function wallPiece(kit: KitKey, x: number, y: number, z: number, nx: number, nz: number, scale = WALL_SCALE): LayoutEntry {
  return entry(kit, x + nx * 0.3 * scale, y, z + nz * 0.3 * scale, Math.atan2(nx, nz), scale);
}

/** Every 4th piece along a long wall is a pilaster; the others are plain with some damaged ones low down. */
function wallKit(i: number, course: number, random: () => number): KitKey {
  if (i % 4 === 0) return 'crypt_wall_column';
  return course === 0 && random() < 0.25 ? 'crypt_wall_damaged' : 'crypt_wall';
}

/** Three courses of wall pieces from (x0, z0) along (dx, dz), `count` pieces of 3 m, facing (nx, nz). */
function wallRun(
  x0: number,
  z0: number,
  dx: number,
  dz: number,
  count: number,
  nx: number,
  nz: number,
  random: () => number,
  pilasters = true,
): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = x0 + dx * WALL_SCALE * i;
    const z = z0 + dz * WALL_SCALE * i;
    for (let course = 0; course < COURSES; course += 1) {
      const kit = pilasters ? wallKit(i, course, random) : course === 0 && random() < 0.25 ? 'crypt_wall_damaged' : 'crypt_wall';
      out.push(wallPiece(kit, x, course * COURSE_HEIGHT, z, nx, nz));
    }
  }
  return out;
}

/** Length of the hall in 3 m pieces. */
const HALL_PIECES = Math.round((CRYPT_BACK_Z - CRYPT_EXIT_Z) / WALL_SCALE);

function wallEntries(): LayoutEntry[] {
  const random = rng(303);
  const out: LayoutEntry[] = [];
  const firstZ = CRYPT_EXIT_Z + WALL_SCALE / 2;
  // Side walls, facing the hall.
  out.push(...wallRun(-HALL_HALF_WIDTH, firstZ, 0, 1, HALL_PIECES, 1, 0, random));
  out.push(...wallRun(HALL_HALF_WIDTH, firstZ, 0, 1, HALL_PIECES, -1, 0, random));
  // Back wall (behind the spawn, facing -Z) and exit wall (facing +Z): four pieces each, 12 m.
  out.push(...wallRun(-HALL_HALF_WIDTH + WALL_SCALE / 2, CRYPT_BACK_Z, 1, 0, 4, 0, -1, random, false));
  out.push(...wallRun(-HALL_HALF_WIDTH + WALL_SCALE / 2, CRYPT_EXIT_Z, 1, 0, 4, 0, 1, random, false));
  // Cross walls of the three stations: the middle 6 m, from the floor to the ceiling, an aisle at each side.
  for (const z of [ORDER_WALL_Z, MATCH_WALL_Z, ALTAR_WALL_Z]) {
    out.push(...wallRun(-WALL_SCALE / 2, z, 1, 0, 2, 0, 1, random, false));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pillars, the altar, tombs, coffins, candles and debris
// ---------------------------------------------------------------------------

/** Pillars at the ends of each cross wall: a 1.3 m square shaft from the floor to the ceiling. */
const PILLAR_SCALE = CRYPT_CEILING_Y / 1.125;
const PILLAR_X = 3;

function pillarEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (const wallZ of [ORDER_WALL_Z, MATCH_WALL_Z, ALTAR_WALL_Z]) {
    for (const side of [-1, 1]) out.push(prop('crypt_pillar_large', side * PILLAR_X, wallZ + 0.65, 0, PILLAR_SCALE, 0));
  }
  return out;
}

/**
 * The numeric altar: a stone plinth in front of its cross wall and a stone stele behind the keypad. The code made
 * keypad face and slate (entities/RuneAltar.ts, `setPortable(false)`) stand at `CRYPT_STATIONS.numericAltar`.
 */
function altarEntries(): LayoutEntry[] {
  const steleScale = 1.7;
  return [
    prop('crypt_altar', 0, ALTAR_Z, 0, 1.5, 0),
    wallPiece('crypt_wall_column', 0, 0, ALTAR_WALL_Z, 0, 1, steleScale),
    wallPiece('crypt_wall_column', 0, COURSE_HEIGHT * (steleScale / WALL_SCALE), ALTAR_WALL_Z, 0, 1, steleScale),
  ];
}

/** Two rows of stone tombs in the nave, at x = ±`TOMB_X`, along the walk. Row centers (z): clear of the stations. */
const TOMB_X = 2.5;
const TOMB_ROWS: readonly number[] = [32.0, 27.8, 22.8, 14.0, 11.4, 6.6, -3.4, -8.6, -17.2, -21.0];
/** A tomb slab is the crypt altar model, 2.08 m long at scale 2, turned to lie along the walk. */
const TOMB_SCALE = 2;

function tombEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  TOMB_ROWS.forEach((z, i) => {
    for (const side of [-1, 1]) out.push(prop('crypt_altar', side * TOMB_X, z, Math.PI / 2, TOMB_SCALE, 0));
    // A small pumpkin on the top of some of the slabs.
    if (i % 3 === 1) out.push(prop('pumpkin_small', -TOMB_X, z + 0.3, 0.4 * i, 0.7, 0.98));
  });
  return out;
}

/** Candle clusters: the light pools of the hall, in pairs across the hall every 10 m (8 to 12 m apart, requirement 15.7). */
export const CRYPT_CANDLE_Z: readonly number[] = [29, 19, 9, -1, -11, -21];
export const CRYPT_CANDLE_X = 5.2;
/** The candle positions as [x, z] pairs. */
export const CRYPT_CANDLES: readonly (readonly [number, number])[] = CRYPT_CANDLE_Z.flatMap((z) => [
  [-CRYPT_CANDLE_X, z] as const,
  [CRYPT_CANDLE_X, z] as const,
]);

/** Coffins lie along the side walls between the candle clusters and the wall pilasters: [side, z]. */
const COFFINS: readonly (readonly [number, number])[] = [
  [-1, 32],
  [1, 26.5],
  [-1, 21],
  [1, 15.5],
  [-1, 5],
  [1, -5],
  [-1, -16.5],
  [1, -16.5],
];

function dressingEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (const [x, z] of CRYPT_CANDLES) out.push(prop('candle_cluster', x, z, 0.3, 1, 0));
  for (const [side, z] of COFFINS) out.push(prop('coffin', side * 5, z, side * 0.04, 2, 0));
  // Jack o' lanterns flank each door.
  for (const z of [ORDER_WALL_Z, MATCH_WALL_Z]) {
    for (const side of [-1, 1]) out.push(prop('pumpkin_jack', side * 1.9, z + 1, -side * 0.5, 0.45, 0));
  }
  for (const side of [-1, 1]) out.push(prop('pumpkin_jack', side * 2.7, CRYPT_EXIT_Z + 0.9, -side * 0.5, 0.45, 0));
  return out;
}

/** Debris: broken stones and fallen wall pieces leaning on the tombs, and a few small pumpkins. [kit, x, z, turn, scale, lean]. */
const DEBRIS: readonly (readonly [KitKey, number, number, number, number, number])[] = [
  ['grave_broken', 0.9, 25.5, 0.4, 0.9, 0],
  ['grave_broken', -1.0, 9.0, 2.2, 0.9, 0],
  ['grave_broken', 1.1, -6.0, 1.1, 0.9, 0],
  ['grave_broken', -0.9, -19.0, 2.8, 0.9, 0],
  ['crypt_wall_damaged', -4.0, 12.5, 0.6, 0.7, 0.22],
  ['crypt_wall_damaged', 4.1, 29.5, 2.4, 0.7, -0.22],
  ['crypt_wall_damaged', -4.2, -14.5, 1.7, 0.7, 0.2],
  ['pumpkin_small', 1.0, 17.0, 0.2, 0.7, 0],
  ['pumpkin_small', -1.2, 0.0, 1.4, 0.7, 0],
  ['pumpkin_small', 0.8, -15.5, 2.0, 0.7, 0],
];

function debrisEntries(): LayoutEntry[] {
  return DEBRIS.map(([kit, x, z, turn, scale, lean]) => {
    const placed = prop(kit, x, z, turn, scale, 0);
    return lean === 0 ? placed : { ...placed, rotZ: lean };
  });
}

// ---------------------------------------------------------------------------
// The layout
// ---------------------------------------------------------------------------

/** The Crypt, as plain layout entries for `parseLayout(.., CRYPT_LAYOUT_BOUNDS)`. */
export const CRYPT_LAYOUT: readonly LayoutEntry[] = [
  ...floorEntries(),
  ...ceilingEntries(),
  ...wallEntries(),
  ...pillarEntries(),
  ...altarEntries(),
  ...tombEntries(),
  ...dressingEntries(),
  ...debrisEntries(),
];
