import type { BellPlacement } from './bells';
import type { KitKey } from './kitRegistry';
import type { LayoutBounds, LayoutEntry, Vec3 } from './layout';
import { entry, prop } from './street.layout';

/**
 * Zone 4, the Bell Tower (docs/concept/zone4-boss.jpg).
 *
 * The open top of the tower: a stone hall 9 m wide and 27 m long under the night sky, with no roof. Each
 * side wall is three stone arches (`tower_arch_top`, 4.5 m building modules, two to an arch), the wall behind
 * the player holds one more, and the far wall holds a fifth where the Pumpkin Warden stands. The moon and the
 * sky show through the arches, and low parapets close the openings at the floor. Two large bells hang from
 * timber beams in the side arches and a smaller one in the far arch (`BELLTOWER_BELLS`, built in code by
 * bells.ts).
 *
 * The far end is the warden's landing: a stone platform `LANDING_Y` high with two flights of stairs up to it,
 * one at each wall, and a wall face between them. The player walks the floor in front of the landing; the
 * flights are solid. Stone pillars stand at the corners and where the arches meet, candle clusters give a
 * light pool every 8 to 12 m (requirement 12.9) and stone benches and pumpkins line the two sides of the
 * walk, so no 4 by 4 m patch of floor is left empty.
 *
 * Coordinates: meters, +Y up, the same frame as the other zone layouts. The hall runs along Z and the player
 * looks down -Z (yaw 0). Every entry uses a kit key from kitRegistry.ts. The bells are code made (bells.ts),
 * so they are placements here, not layout entries.
 */

/** Inner half width of the hall: the side walls' inner faces stand at x = ±`HALL_HALF_WIDTH`. */
export const HALL_HALF_WIDTH = 4.5;
/** Inner face of the wall behind the spawn and of the far wall behind the landing. */
export const TOWER_BACK_Z = 13.5;
export const TOWER_FRONT_Z = -13.5;

/** The floor in front of the landing is flat: stone slabs at y 0. */
export const BELLTOWER_FLOOR_Y = 0;

/** Player eye position at the start, at the back of the hall, looking down the walk toward the landing. */
export const BELLTOWER_SPAWN: Vec3 = [0, 1.6, 11.5];

/** Front face of the landing and its height. The landing is the stone platform that runs back to the far wall. */
export const LANDING_Z = -7.5;
/** Wall piece scale of the landing's front face: a `crypt_wall` piece is 0.725 m tall at scale 1. */
const FACE_SCALE = 1.5;
export const LANDING_Y = 0.725 * FACE_SCALE;

/** Where the Pumpkin Warden stands: the middle of the landing, 2.5 m in front of the far wall. */
export const WARDEN_POST: Vec3 = [0, LANDING_Y, -11];

/**
 * Where the player center may walk: the hall in front of the landing. The controller keeps the capsule inside.
 * It is 0.4 m short of each wall (the other halls leave 0.5 m) so a row of 6 spirit chains, 8.1 m wide, fits.
 */
export const BELLTOWER_WALK_BOUNDS = {
  minX: -HALL_HALF_WIDTH + 0.4,
  maxX: HALL_HALF_WIDTH - 0.4,
  minZ: LANDING_Z + 0.5,
  maxZ: TOWER_BACK_Z - 0.5,
} as const;

/** Every entry must sit inside this box (the hall, its walls, the arches' pivots and the floor out past the walls). */
export const BELLTOWER_LAYOUT_BOUNDS: LayoutBounds = {
  min: [-10, -1, -20],
  max: [10, 8, 18],
};

// ---------------------------------------------------------------------------
// Floor and landing
// ---------------------------------------------------------------------------

/** Slab size: 3 m cells, like the other zones' base slabs. The slab model is 0.025 m thick per unit of scale. */
const SLAB_SCALE = 3;
const SLAB_THICK = 0.025 * SLAB_SCALE;
/** Slab cell centers across the hall (3 cells of 3 m, exactly the hall's width). */
const SLAB_X: readonly number[] = [-3, 0, 3];

function floorEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  // The floor from the back wall to the landing's front face (z 13.5 to -7.5).
  for (let z = 12; z >= -6; z -= SLAB_SCALE) {
    for (const x of SLAB_X) out.push(entry('cobble_road', x, BELLTOWER_FLOOR_Y - SLAB_THICK, z, 0, SLAB_SCALE));
  }
  // The landing's top, from its front face to the far wall (z -7.5 to -13.5), its top at `LANDING_Y`.
  for (const z of [-9, -12]) {
    for (const x of SLAB_X) out.push(entry('cobble_road', x, LANDING_Y - SLAB_THICK, z, 0, SLAB_SCALE));
  }
  return out;
}

/**
 * One crypt wall piece whose face passes through (x, z) and looks along (nx, nz), a unit axis vector. The piece
 * is a thin slab behind its face (model z -0.5 to -0.3), so it moves 0.3 of its scale along the normal.
 */
function slabPiece(kit: KitKey, x: number, y: number, z: number, nx: number, nz: number, scale: number): LayoutEntry {
  return entry(kit, x + nx * 0.3 * scale, y, z + nz * 0.3 * scale, Math.atan2(nx, nz), scale);
}

/** Stair piece scale: one `tower_stairs` piece is 1 m of run, 1 m of rise and 0.5 m wide at scale 1. */
const STAIR_SCALE = LANDING_Y;
/** Pieces per flight, side by side along the wall. Five of 0.54 m reach from the wall to 1.78 m from the middle. */
const STAIR_PIECES = 5;
const STAIR_WIDTH = 0.5 * STAIR_SCALE;
/** The inner edge of each flight, in meters from the middle of the hall. */
export const STAIR_INNER_X = HALL_HALF_WIDTH - STAIR_PIECES * STAIR_WIDTH;

/**
 * Where each flight meets the hall floor: its foot, the head of the stairs for whoever comes down them. A
 * skeleton spawns here (design 6.2: skeleton spawns at the stair heads). Floor level, centered on the flight.
 */
export const BELLTOWER_STAIR_HEADS: readonly Vec3[] = [-1, 1].map((side) => [
  side * ((STAIR_INNER_X + HALL_HALF_WIDTH) / 2),
  BELLTOWER_FLOOR_Y,
  LANDING_Z + 1.02 * STAIR_SCALE + 0.5,
] as const);

function landingEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  // The front face between the flights: three overlapping pieces, the middle one 4 mm back so no faces share a plane.
  [-1.185, 0, 1.185].forEach((x, i) => out.push(slabPiece('crypt_wall', x, 0, LANDING_Z - (i === 1 ? 0.004 : 0), 0, 1, FACE_SCALE)));
  // Two flights climbing toward -Z, one at each wall. The model climbs along its +X, so a turn of 90 degrees.
  for (const side of [-1, 1]) {
    for (let i = 0; i < STAIR_PIECES; i += 1) {
      const x = side * (STAIR_INNER_X + STAIR_WIDTH * (i + 0.5));
      out.push(entry('tower_stairs', x, 0, LANDING_Z + 0.5 * STAIR_SCALE, Math.PI / 2, STAIR_SCALE));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Arches and walls
// ---------------------------------------------------------------------------

/** Arch module scale: one half arch is 4.5 m wide and 4.5 m tall. An arch is two of them, 9 m wide. */
export const ARCH_SCALE = 4.5;
/** Height of the walls (their top edge). */
export const WALL_TOP_Y = ARCH_SCALE;
/** Top of an arch's opening above its floor: the curve's apex is at 0.8 of a module. */
export const ARCH_APEX = 0.8 * ARCH_SCALE;
/** An arch's opening is 1.4 modules wide at the floor (the piers take 0.3 of each module). */
export const ARCH_OPENING = 1.4 * ARCH_SCALE;
/** The slab of an arch module is 0.1 of a module thick. */
export const WALL_THICK = 0.1 * ARCH_SCALE;

/** One arch: its middle on the wall's inner face, the direction that face looks (into the hall) and the floor it stands on. */
export interface ArchDef {
  readonly x: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  readonly y: number;
}

/** Centers of the arches along each side wall; three arches of 9 m make the 27 m of the hall. */
const SIDE_ARCH_Z: readonly number[] = [9, 0, -9];

export const TOWER_ARCHES: readonly ArchDef[] = [
  ...SIDE_ARCH_Z.map((z): ArchDef => ({ x: -HALL_HALF_WIDTH, z, nx: 1, nz: 0, y: 0 })),
  ...SIDE_ARCH_Z.map((z): ArchDef => ({ x: HALL_HALF_WIDTH, z, nx: -1, nz: 0, y: 0 })),
  { x: 0, z: TOWER_BACK_Z, nx: 0, nz: -1, y: 0 },
  { x: 0, z: TOWER_FRONT_Z, nx: 0, nz: 1, y: LANDING_Y },
];

/**
 * The two half arch modules of an arch. The model is a 0.1 module thick slab (model x 0.4 to 0.5) with the arch's
 * curve running from its -Z edge at 0.8 of the height down to its +Z pier, so a second module turned half way
 * round, moved so its slab lies in the same plane, closes the arch with the apex at the arch's middle.
 */
function archEntries(arch: ArchDef): LayoutEntry[] {
  const s = ARCH_SCALE;
  // The model's +X turns to (cos t, -sin t) and its +Z to (sin t, cos t). The slab's hall side is its +X face.
  const t = Math.atan2(-arch.nz, arch.nx);
  const zx = Math.sin(t);
  const zz = Math.cos(t);
  return [
    entry('tower_arch_top', arch.x - 0.5 * s * arch.nx + 0.5 * s * zx, arch.y, arch.z - 0.5 * s * arch.nz + 0.5 * s * zz, t, s),
    entry('tower_arch_top', arch.x + 0.4 * s * arch.nx - 0.5 * s * zx, arch.y, arch.z + 0.4 * s * arch.nz - 0.5 * s * zz, t + Math.PI, s),
  ];
}

/** Parapet pieces in an arch's opening: four of 1.575 m (a `crypt_wall` piece is 0.725 m tall at scale 1), 1.14 m high. */
const PARAPET_SCALE = ARCH_OPENING / 4;

function parapetEntries(arch: ArchDef): LayoutEntry[] {
  const t = Math.atan2(-arch.nz, arch.nx);
  const zx = Math.sin(t);
  const zz = Math.cos(t);
  const out: LayoutEntry[] = [];
  for (let i = 0; i < 4; i += 1) {
    const along = (i - 1.5) * PARAPET_SCALE;
    // 4 cm in front of the wall's inner face, so the parapet never shares a plane with the piers.
    out.push(slabPiece('crypt_wall', arch.x + arch.nx * 0.04 + zx * along, arch.y, arch.z + arch.nz * 0.04 + zz * along, arch.nx, arch.nz, PARAPET_SCALE));
  }
  return out;
}

function wallEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (const arch of TOWER_ARCHES) {
    out.push(...archEntries(arch));
    // The far arch is the warden's backdrop: it stays open.
    if (arch.z !== TOWER_FRONT_Z) out.push(...parapetEntries(arch));
  }
  return out;
}

/** Square stone pillars at the four corners and where two side arches meet: 4.5 m tall, 0.72 m square. */
const PILLAR_X = HALL_HALF_WIDTH + 0.1;

function pillarEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (const side of [-1, 1]) {
    out.push(prop('tower_pillar', side * PILLAR_X, TOWER_BACK_Z - 0.3, 0, ARCH_SCALE, 0));
    out.push(prop('tower_pillar', side * PILLAR_X, TOWER_FRONT_Z + 0.3, 0, ARCH_SCALE, LANDING_Y));
    for (const z of [4.5, -4.5]) out.push(prop('tower_pillar', side * PILLAR_X, z, 0, ARCH_SCALE, 0));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Bells
// ---------------------------------------------------------------------------

/** Middle of the wall slab, where a bell hangs in an arch's opening. */
const WALL_MID_X = HALL_HALF_WIDTH + WALL_THICK / 2;

/** The side bells hang in the side arches next to the landing, so they frame the warden (zone4-boss.jpg). */
const SIDE_BELL_Z = SIDE_ARCH_Z[SIDE_ARCH_Z.length - 1]!;

/**
 * The bells, hung from beams across the arches (requirement 16.12, 2 or 3 bells): one large bell at each side
 * in the arch next to the landing, framing the warden as in the concept, and a smaller one in the far arch,
 * behind the warden's head. The mouths of the side bells hang 2.1 m over the floor, above a standing
 * player's head.
 */
export const BELLTOWER_BELLS: readonly BellPlacement[] = [
  { id: 'left', x: -WALL_MID_X, y: 3.55, z: SIDE_BELL_Z, rotY: Math.PI / 2, scale: 0.95, beamLength: 3.4 },
  { id: 'right', x: WALL_MID_X, y: 3.55, z: SIDE_BELL_Z, rotY: Math.PI / 2, scale: 0.95, beamLength: 3.4 },
  { id: 'far', x: 0, y: LANDING_Y + 3.3, z: TOWER_FRONT_Z - WALL_THICK / 2, rotY: 0, scale: 0.6, beamLength: 3.2 },
];

// ---------------------------------------------------------------------------
// Candles, benches, pumpkins and debris
// ---------------------------------------------------------------------------

/**
 * Candle clusters: the light pools of the tower, zigzag along the walk, each one 8.9 to 11.1 m from its nearest
 * neighbor (8 to 12 m, requirement 12.9). [x, z, y]: the last one stands on the landing.
 */
export const BELLTOWER_CANDLES: readonly (readonly [number, number, number])[] = [
  [-3.5, 10, 0],
  [3.7, 1.5, 0],
  [-3.7, -3.5, 0],
  [3.7, -11.5, LANDING_Y],
];

/**
 * Stone benches and pumpkins in two rows along the walk, at x = ±2.4 and 4 m apart, so a 4 by 4 m patch of floor
 * always holds one. [z, left kit, right kit].
 */
const WALK_ROWS: readonly (readonly [number, KitKey, KitKey])[] = [
  [-4.6, 'crypt_altar', 'pumpkin'],
  [-1.2, 'pumpkin', 'crypt_altar'],
  [2.8, 'crypt_altar', 'pumpkin'],
  [6.8, 'pumpkin', 'crypt_altar'],
  [10.8, 'crypt_altar', 'pumpkin'],
];
const WALK_ROW_X = 2.4;

function rowEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  WALK_ROWS.forEach(([z, left, right], i) => {
    out.push(prop(left, -WALK_ROW_X, z, 0.08 * i, 1.2, 0));
    out.push(prop(right, WALK_ROW_X, z, -0.06 * i, 1.2, 0));
  });
  return out;
}

function candleEntries(): LayoutEntry[] {
  return BELLTOWER_CANDLES.map(([x, z, y]) => prop('candle_cluster', x, z, 0.3, 1, y));
}

/** Debris: fallen wall pieces leaning on the walls, broken stones and small pumpkins. [kit, x, z, turn, scale, lean, y]. */
const DEBRIS: readonly (readonly [KitKey, number, number, number, number, number, number])[] = [
  ['crypt_wall_damaged', 3.6, 6.2, 1.9, 0.7, 0.22, 0],
  ['crypt_wall_damaged', -3.7, -2.0, 0.6, 0.7, -0.2, 0],
  ['crypt_wall_damaged', 3.5, 12.4, 2.4, 0.7, 0.2, 0],
  ['crypt_wall_damaged', -3.4, -12.6, 0.3, 0.7, 0.2, LANDING_Y],
  ['grave_broken', -3.6, 7.0, 0.8, 1.1, 0, 0],
  ['grave_broken', 3.4, -3.5, 2.2, 1.1, 0, 0],
  ['pumpkin_small', -3.8, 12.5, 0.4, 0.8, 0, 0],
  ['pumpkin_small', 3.9, -6.0, 1.4, 0.8, 0, 0],
  ['pumpkin_small', -3.9, 3.0, 2.0, 0.8, 0, 0],
  ['pumpkin', -3.6, -9.5, 0.5, 1.1, 0, LANDING_Y],
  ['pumpkin_jack', -1.3, -8.4, 0.5, 0.7, 0, LANDING_Y],
  ['pumpkin_jack', 1.3, -8.4, -0.5, 0.7, 0, LANDING_Y],
];

function debrisEntries(): LayoutEntry[] {
  return DEBRIS.map(([kit, x, z, turn, scale, lean, y]) => {
    const placed = prop(kit, x, z, turn, scale, y);
    return lean === 0 ? placed : { ...placed, rotZ: lean };
  });
}

// ---------------------------------------------------------------------------
// The layout
// ---------------------------------------------------------------------------

/** The Bell Tower, as plain layout entries for `parseLayout(.., BELLTOWER_LAYOUT_BOUNDS)`. */
export const BELLTOWER_LAYOUT: readonly LayoutEntry[] = [
  ...floorEntries(),
  ...landingEntries(),
  ...wallEntries(),
  ...pillarEntries(),
  ...rowEntries(),
  ...candleEntries(),
  ...debrisEntries(),
];
