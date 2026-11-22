import type { CobbleStreet } from './cobbles';
import { doorstepDressing } from './doorstepDressing';
import { KIT_BOUNDS } from './kitBounds';
import type { KitKey } from './kitRegistry';
import { parseLayout, type LayoutBounds, type LayoutEntry, type PlacedEntry, type Vec3 } from './layout';
import { wallLanternAt } from './wallLanterns';

/**
 * Hollowmere Lane look test street (docs/concept/street.jpg).
 *
 * Coordinates: meters, +Y up. The street runs along Z. The player starts at the
 * graveyard gate (+Z) and looks down -Z toward the moon at the far end. +X is the
 * right hand side. Every entry uses a kit key from kitRegistry.ts.
 *
 * Building modules (Kenney Fantasy Town Kit) are 1 m cells at scale 1. They are
 * placed at `MODULE` scale, so one wall piece is one 3 m story. Each upper story
 * juts out toward the street (`jetty`) and every house leans in a little (`lean`),
 * so the upper floors close in over the player like in the concept art.
 */

/** Building module scale: one Kenney 1 m cell becomes a 3 m story. */
export const MODULE = 3;

export const STREET = {
  /** z of the street start (graveyard gate end). */
  startZ: 20,
  /** z of the street end (moon end). Houses and fog continue past it. */
  endZ: -20,
  /** Distance from the street center line to the ground floor facades. */
  halfWidth: 4.5,
  /** Distance from the center line to the curb: the street face of the curb stones, where the raised sidewalk starts. */
  curb: 3,
} as const;

/** Street length in meters (40). */
export const STREET_LENGTH = STREET.startZ - STREET.endZ;

/** Player eye position at the start, just inside the graveyard gate. */
export const SPAWN: Vec3 = [0, 1.6, STREET.startZ - 2];

/**
 * Where answer wisps drift in this street (the `wispArea` of a zone world, design 6.1): 7 m in
 * front of the spawn, so sign text stays readable, between the facades with 0.6 m to spare on each
 * side. The heads float at eye height and the signs they hold hang at chest height, so from the
 * spawn view the signs stay above the blaster at the bottom right. Depth drift stays small, so signs
 * side by side keep their gap on screen.
 */
export const STREET_WISP_AREA = { x: 0, z: SPAWN[2] - 7, halfWidth: 3.9, halfDepth: 0.5, y: 1.6 } as const;

/** Center of the world parchment (the `scrollAnchor` of a zone world): high over the street, past the wisps. */
export const STREET_SCROLL_ANCHOR: Vec3 = [0, 5.6, SPAWN[2] - 14];

/**
 * Where the player center may walk: the street between the ground floor facades,
 * from the graveyard gate to the street end. The controller keeps the capsule inside.
 */
export const STREET_WALK_BOUNDS = {
  minX: -STREET.halfWidth,
  maxX: STREET.halfWidth,
  minZ: STREET.endZ,
  maxZ: STREET.startZ,
} as const;

/** Where the player stands: cobbles at 0, the raised sidewalk past the curb a step higher. */
export function walkHeight(x: number): number {
  return Math.abs(x) > STREET.curb ? SIDEWALK_TOP : 0;
}

/** Every entry must sit inside this box (graveyard behind the start, fog silhouettes past the end). */
export const STREET_LAYOUT_BOUNDS: LayoutBounds = {
  min: [-14, -1, -40],
  max: [14, 16, 32],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Deterministic random numbers (mulberry32), so the layout is the same every load. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number): number => Math.round(n * 1000) / 1000 + 0;

export function entry(kit: KitKey, x: number, y: number, z: number, rotY = 0, scale = 1, rotZ = 0): LayoutEntry {
  const e: LayoutEntry = { kit, pos: [round(x), round(y), round(z)], rotY: round(rotY) };
  if (rotZ !== 0) e.rotZ = round(rotZ);
  if (scale !== 1) e.scale = round(scale);
  return e;
}

/**
 * Places a prop so the center of its ground footprint lands on (x, z), whatever
 * the model's own pivot. Most kit pivots sit off center (fences, candles).
 */
export function prop(kit: KitKey, x: number, z: number, rotY = 0, scale = 1, y = groundY(x, z)): LayoutEntry {
  const { min, max } = KIT_BOUNDS[kit];
  const cx = ((min[0] + max[0]) / 2) * scale;
  const cz = ((min[2] + max[2]) / 2) * scale;
  // Turn the pivot offset by rotY (three.js Y rotation: x' = x cos + z sin, z' = -x sin + z cos).
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return entry(kit, x - (cx * c + cz * s), y, z - (-cx * s + cz * c), rotY, scale);
}

/** Side of the street: -1 left, +1 right. */
type Side = -1 | 1;

/** Turn that makes a wall's outer face (+X in the model) face the street center. */
const facingStreet = (side: Side): number => (side > 0 ? Math.PI : 0);

// ---------------------------------------------------------------------------
// Houses
// ---------------------------------------------------------------------------

/**
 * Wall module letters used in house facades. All are half timbered plaster modules
 * (dark beams on stone-blue plaster, atlas remap 'half-timber'):
 * D door with a plank leaf and doorstep, W small paned window, S window with open
 * shutters, P plain wall with a cross or diagonal brace, T plain wall with a rail
 * and stone patches (facadeDetails.ts).
 */
const WALLS = {
  D: 'wall_timber_door',
  W: 'wall_timber_window',
  S: 'wall_timber_shutters',
  P: 'wall_timber_cross',
  T: 'wall_timber_rail',
} as const satisfies Record<string, KitKey>;

type WallLetter = keyof typeof WALLS;

/** Facade wall kits, for tests and tools. */
export const FACADE_KITS: readonly KitKey[] = [...Object.values(WALLS), 'wall_timber_diagonal'];

/**
 * Modules whose street side is their -X face (the shutters and the glass sit
 * there): the layout turns them around. Value: model x of that face at scale 1.
 */
const BACK_FACED: Partial<Readonly<Record<KitKey, number>>> = {
  wall_timber_shutters: 0.4,
};

/** Model x of the street face of an ordinary wall module at scale 1. */
const FRONT_FACE_X = 0.5;

/** Model x (scale 1) of the face a facade kit turns toward the street. */
export function streetFaceX(kit: KitKey): number {
  return BACK_FACED[kit] ?? FRONT_FACE_X;
}

/** Plain walls alternate between a cross and a diagonal brace, picked by position. */
function plainWall(story: number, i: number, z: number): KitKey {
  return Math.abs(story + i + Math.round(z)) % 2 === 0 ? 'wall_timber_diagonal' : 'wall_timber_cross';
}

/**
 * Entry for a facade module whose street face (model x = FRONT_FACE_X, rotated
 * with the wall) must land where an ordinary module at (cellX, y, z) puts it.
 * Back faced modules are turned half way round and moved so their -X face lands there.
 */
function facadeEntry(kit: KitKey, cellX: number, y: number, z: number, rotY: number, rotZ: number): LayoutEntry {
  const backFace = BACK_FACED[kit];
  if (backFace === undefined) return entry(kit, cellX, y, z, rotY, MODULE, rotZ);
  // Street face point of the ordinary module: pos + Ry(rotY) Rz(rotZ) (FRONT_FACE_X * MODULE, 0, 0).
  const a = FRONT_FACE_X * MODULE;
  const fx = cellX + a * Math.cos(rotZ) * Math.cos(rotY);
  const fy = y + a * Math.sin(rotZ);
  const fz = z - a * Math.cos(rotZ) * Math.sin(rotY);
  // Turned half way round, the lean flips sign so the top still tips toward the street.
  const flipY = rotY > 0 ? rotY - Math.PI : rotY + Math.PI;
  const flipZ = -rotZ;
  const b = backFace * MODULE;
  return entry(
    kit,
    fx - b * Math.cos(flipZ) * Math.cos(flipY),
    fy - b * Math.sin(flipZ),
    fz + b * Math.cos(flipZ) * Math.sin(flipY),
    flipY,
    MODULE,
    flipZ,
  );
}

interface House {
  side: Side;
  /** z of the house end nearest the street start. The house runs toward -Z. */
  z: number;
  /** One string per story, ground floor first, one letter per 3 m module (see WALLS). */
  floors: readonly string[];
  /** How far each upper story juts toward the street, in meters. */
  jetty: number;
  /** Inward lean in radians. */
  lean: number;
  /** 'eave': ridge along the street. 'gable': the gable end faces the street. */
  roof: 'eave' | 'gable';
  /** Use the steep roof. Its atlas paints it red, so the look test street does not use it. */
  high?: boolean;
  chimney?: boolean;
  /** Also close the ground floor ends (next to open ground instead of a neighbor). */
  openEnds?: boolean;
}

/** Distance from the street center to a house's facade at a story's base. */
function facadeAt(house: House, story: number): number {
  const y = story * MODULE;
  return STREET.halfWidth - story * house.jetty - y * Math.tan(house.lean);
}

function houseEntries(house: House): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  const { side } = house;
  const width = house.floors[0]!.length;
  const rotY = facingStreet(side);
  // Ry(rotY) * Rz(rotZ) tips the wall top toward the street for both sides.
  const rotZ = -house.lean;
  const zMax = house.z;
  const zMin = house.z - width * MODULE;

  house.floors.forEach((row, story) => {
    if (row.length !== width) throw new Error(`House at z ${house.z}: every story needs ${width} modules.`);
    const facade = facadeAt(house, story);
    // The wall's outer face sits at model x = 0.5, so the cell center is half a module behind the facade.
    const cellX = side * (facade + MODULE / 2);
    const y = story * MODULE;
    [...row].forEach((letter, i) => {
      const lettered = WALLS[letter as WallLetter];
      if (!lettered) throw new Error(`House at z ${house.z}: unknown wall letter "${letter}".`);
      const z = zMax - (i + 0.5) * MODULE;
      const kit = letter === 'P' ? plainWall(story, i, z) : lettered;
      out.push(facadeEntry(kit, cellX, y, z, rotY, rotZ));
    });
    // End walls close the gaps where neighbors jut out differently or stand lower.
    if (story > 0 || house.openEnds) {
      out.push(entry('wall_timber_cross', cellX, y, zMax - MODULE / 2, -Math.PI / 2, MODULE));
      out.push(entry('wall_timber_cross', cellX, y, zMin + MODULE / 2, Math.PI / 2, MODULE));
    }
    // Beam under each jutting story.
    if (story > 0) {
      for (let i = 0; i < width; i += 1) {
        out.push(entry('overhang', side * (facadeAt(house, story - 1) + MODULE / 2), y - MODULE, zMax - (i + 0.5) * MODULE, rotY, MODULE, rotZ));
      }
    }
  });

  const top = house.floors.length;
  const roofY = top * MODULE;
  const roofFacade = facadeAt(house, top - 1) - MODULE * Math.tan(house.lean);
  const roofX = side * (roofFacade + MODULE / 2);
  const roofKit: KitKey = house.high ? 'roof_high_gable' : 'roof_gable';
  for (let i = 0; i < width; i += 1) {
    const z = zMax - (i + 0.5) * MODULE;
    if (house.roof === 'eave') out.push(entry(roofKit, roofX, roofY, z, rotY, MODULE, rotZ));
    else out.push(entry(roofKit, roofX, roofY, z, Math.PI / 2, MODULE));
  }
  if (house.chimney) {
    out.push(entry('chimney', roofX + side * MODULE * 0.2, roofY + MODULE * 0.15, zMin + MODULE * 0.6, rotY, MODULE));
  }
  return out;
}

/** Right side (+X), from the start toward the moon. */
// Jetty 0.75 to 0.9 m per story and a 4 to 6 degree lean: three story houses close
// the street from 9 m at the ground to under 5 m at the eaves (docs/concept/street.jpg).
// Each house leans a little differently, so the row reads crooked.

const RIGHT_HOUSES: House[] = [
  { side: 1, z: 20, floors: ['DT', 'SW', 'WS'], jetty: 0.8, lean: 0.075, roof: 'eave', chimney: true, openEnds: true },
  { side: 1, z: 14, floors: ['D', 'S', 'W'], jetty: 0.75, lean: 0.09, roof: 'gable' },
  { side: 1, z: 11, floors: ['TDT', 'WSP'], jetty: 0.9, lean: 0.07, roof: 'eave', chimney: true },
  // Two stories: a third one would clip the moon's right edge seen from the spawn.
  { side: 1, z: 2, floors: ['DS', 'WS'], jetty: 0.75, lean: 0.095, roof: 'eave' },
  { side: 1, z: -4, floors: ['D', 'W'], jetty: 0.85, lean: 0.08, roof: 'gable' },
  { side: 1, z: -7, floors: ['TD', 'SS'], jetty: 0.8, lean: 0.07, roof: 'eave', chimney: true },
  { side: 1, z: -13, floors: ['D', 'W'], jetty: 0.9, lean: 0.09, roof: 'gable' },
  { side: 1, z: -16, floors: ['DT', 'WS'], jetty: 0.8, lean: 0.075, roof: 'eave' },
  // Past the street end: fog silhouettes.
  { side: 1, z: -22, floors: ['TD', 'WW'], jetty: 0.75, lean: 0.08, roof: 'eave' },
  { side: 1, z: -28, floors: ['D', 'S'], jetty: 0.8, lean: 0.07, roof: 'gable', openEnds: true },
];

/** Left side (-X). The first 8 m are the graveyard plot. */
const LEFT_HOUSES: House[] = [
  { side: -1, z: 12, floors: ['TD', 'WS', 'SW'], jetty: 0.8, lean: 0.08, roof: 'eave', chimney: true, openEnds: true },
  { side: -1, z: 6, floors: ['D', 'S', 'W'], jetty: 0.75, lean: 0.07, roof: 'gable' },
  { side: -1, z: 3, floors: ['DT', 'SP'], jetty: 0.9, lean: 0.09, roof: 'eave' },
  { side: -1, z: -3, floors: ['TDT', 'WSW', 'SPS'], jetty: 0.75, lean: 0.07, roof: 'eave', chimney: true },
  { side: -1, z: -12, floors: ['D', 'W'], jetty: 0.85, lean: 0.095, roof: 'gable' },
  { side: -1, z: -15, floors: ['DT', 'WS', 'WP'], jetty: 0.8, lean: 0.08, roof: 'eave' },
  // Past the street end: fog silhouettes.
  { side: -1, z: -21, floors: ['TD', 'SW'], jetty: 0.75, lean: 0.07, roof: 'eave' },
  { side: -1, z: -27, floors: ['D', 'W'], jetty: 0.8, lean: 0.08, roof: 'gable', openEnds: true },
];

/** Low house across the far end, facing the player. Kept low so the moon stays clear above it. */
function endHouse(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  const z = -33;
  // Outer face toward +Z: Ry(-90 degrees) turns the model +X to world +Z.
  const rotY = -Math.PI / 2;
  const row = 'SDS';
  [...row].forEach((letter, i) => {
    const x = -MODULE + i * MODULE;
    out.push(facadeEntry(WALLS[letter as WallLetter], x, 0, z - MODULE / 2, rotY, 0));
    out.push(entry('roof_gable', x, MODULE, z - MODULE / 2, rotY, MODULE));
  });
  return out;
}

// ---------------------------------------------------------------------------
// Ground: cobblestones, sidewalks, graveyard ground
// ---------------------------------------------------------------------------

/** Base slab size. Two slabs span the road between the curbs. */
const BASE_SCALE = STREET.curb;
/** Slab thickness: the model is 0.025 m thick per unit of scale. */
const SLAB = 0.025 * BASE_SCALE;
/**
 * The road base sits this far below the cobble tops: the chunky stones (cobbles.ts)
 * stand 10 cm proud of it, so every gap is a real dark groove.
 */
const STONE_RELIEF = 0.1;
/** Slabs stacked on the sunken base past the curb. Three put the sidewalk 12.5 cm over the cobbles. */
const SIDEWALK_SLABS = 3;
export const SIDEWALK_TOP = SIDEWALK_SLABS * SLAB - STONE_RELIEF;
/** Curb stones stand a little proud of the sidewalk, so they read as their own row of stones. */
export const CURB_TOP = SIDEWALK_TOP + 0.03;

/** z range covered by cobblestones. Elsewhere the road shows its sunken base. */
const STONES_FROM_Z = 21;
const STONES_TO_Z = -26;

/**
 * The cobbled road between the curbs, built in code (cobbles.ts) and passed to the
 * scene builder next to the layout: chunky stones with a curb along each side.
 */
export const STREET_COBBLES: CobbleStreet = {
  roadHalfWidth: STREET.curb,
  fromZ: STONES_FROM_Z,
  toZ: STONES_TO_Z,
  baseY: -STONE_RELIEF,
  topY: 0,
  curbTopY: CURB_TOP,
  seed: 1031,
};

/** Ground height: cobbles at 0, the bare road base a little lower, the sidewalk past the curb raised. */
function groundY(x: number, z: number): number {
  if (Math.abs(x) > STREET.curb) return SIDEWALK_TOP;
  return z <= STONES_FROM_Z && z >= STONES_TO_Z ? 0 : -STONE_RELIEF;
}

/**
 * Base slabs under everything, top at the sunken road base. Past the curb they are
 * stacked to form the sidewalk. The cobblestones and curb stones on top come from
 * `STREET_COBBLES`.
 */
function groundEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (let z = 30 - BASE_SCALE / 2; z > -38; z -= BASE_SCALE) {
    for (let x = -BASE_SCALE * 2.5; x <= BASE_SCALE * 2.5; x += BASE_SCALE) {
      const base = -SLAB - STONE_RELIEF;
      out.push(entry('cobble_road', x, base, z, 0, BASE_SCALE));
      if (Math.abs(x) > STREET.curb) {
        for (let slab = 1; slab <= SIDEWALK_SLABS; slab += 1) out.push(entry('cobble_road', x, base + slab * SLAB, z, 0, BASE_SCALE));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Graveyard: the plot on the left at the start, and the gate behind the player
// ---------------------------------------------------------------------------

/** A straight fence run from (x0, z0) to (x1, z1), panels of `scale` meters. */
export function fenceRun(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  scale: number,
  gateAt = -1,
  brokenAt: readonly number[] = [],
  /** Floor height at (x, z). Default: the street's ground. */
  ground: (x: number, z: number) => number = groundY,
): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  const length = Math.hypot(x1 - x0, z1 - z0);
  const count = Math.max(1, Math.round(length / scale));
  // The fence model runs along +X; three's Y rotation turns +X toward -Z for positive angles.
  const rotY = Math.atan2(-(z1 - z0), x1 - x0);
  for (let i = 0; i < count; i += 1) {
    const f = (i + 0.5) / count;
    const kit: KitKey = i === gateAt ? 'fence_gate' : brokenAt.includes(i) ? 'fence_broken' : 'fence';
    const x = x0 + (x1 - x0) * f;
    const z = z0 + (z1 - z0) * f;
    out.push(prop(kit, x, z, rotY, scale, ground(x, z)));
  }
  return out;
}

/** What `graveyardEntries` builds. The street uses the defaults. */
export interface GraveyardOptions {
  /** Floor height at (x, z) under every prop. Default: the street's ground. */
  readonly ground?: (x: number, z: number) => number;
  /** The low iron fence with the gate across the street at z 21.4. Default true. */
  readonly gateFence?: boolean;
  /** The stone walls that close the yard behind the start (back wall and both sides). Default true. */
  readonly yardWalls?: boolean;
}

/**
 * The graveyard of the look test street: the plot of graves on the left at the start (z 12 to 20), the
 * iron fence with the gate across the street, and the graves, pumpkins and candles behind it. The
 * Graveyard Gate zone (graveyard.layout.ts) reuses it with its own floor, its own taller gate and its
 * own yard walls.
 */
export function graveyardEntries(options: GraveyardOptions = {}): LayoutEntry[] {
  const ground = options.ground ?? groundY;
  const withGateFence = options.gateFence ?? true;
  const withYardWalls = options.yardWalls ?? true;
  const out: LayoutEntry[] = [];
  const random = rng(77);
  const wobble = (): number => (random() - 0.5) * 0.3;
  // Same as `prop`, standing on this call's floor.
  const stand = (kit: KitKey, x: number, z: number, rotY = 0, scale = 1): LayoutEntry => prop(kit, x, z, rotY, scale, ground(x, z));

  // Left plot (z 12 to 20): stone back wall, fence along the street, graves inside.
  for (let z = 20 - MODULE / 2; z > 12; z -= MODULE) {
    out.push(entry('wall_stone', -9 - MODULE / 2, 0, z, 0, MODULE));
  }
  out.push(...fenceRun(-4.2, 20, -4.2, 12.2, 1.35, 2, [4], ground));
  const plotGraves: [KitKey, number, number, number][] = [
    ['grave_cross', -5.4, 18.6, 1.5],
    ['grave_round', -6.9, 18.9, 1.7],
    ['grave_mound', -8.1, 17.2, 0.6],
    ['grave_round', -5.6, 16.1, 1.6],
    ['coffin', -7.1, 15.4, 1.8],
    ['grave_cross', -5.3, 13.6, 1.4],
    ['grave_mound', -7.8, 13.4, 0.55],
    ['grave_round', -6.6, 12.9, 1.5],
  ];
  for (const [kit, x, z, scale] of plotGraves) out.push(stand(kit, x, z, Math.PI / 2 + wobble(), scale));
  out.push(stand('pumpkin_small', -6.2, 17.3, 0.4, 0.55));
  out.push(stand('pumpkin', -8.2, 19.2, 1.1, 0.5));

  // Behind the start: an iron fence across the street with the gate in the middle,
  // graves beyond it, a stone wall closing the view.
  if (withGateFence) out.push(...fenceRun(-4.5, 21.4, 4.5, 21.4, 1.5, 3, [1], ground));
  if (withYardWalls) {
    for (let x = -9 - MODULE / 2; x < 9; x += MODULE) {
      out.push(entry('wall_stone', x + MODULE / 2, 0, 29 + MODULE / 2, Math.PI / 2, MODULE));
    }
    // Right side of the graveyard (the right house row starts at z 20).
    for (let z = 20 + MODULE / 2; z < 29; z += MODULE) {
      out.push(entry('wall_stone', STREET.halfWidth + MODULE / 2, 0, z, Math.PI, MODULE));
    }
    for (let z = 20 + MODULE / 2; z < 29; z += MODULE) {
      out.push(entry('wall_stone', -9 - MODULE / 2, 0, z, 0, MODULE));
    }
  }
  const gateGraves: [KitKey, number, number, number][] = [
    ['grave_cross', -2.8, 23.2, 1.5],
    ['grave_round', -0.9, 24.1, 1.7],
    ['grave_mound', 1.6, 23.6, 0.6],
    ['grave_cross', 3.3, 24.4, 1.4],
    ['coffin', -3.4, 26.1, 1.8],
    ['grave_round', 0.6, 26.6, 1.6],
    ['grave_mound', -6.4, 24.8, 0.55],
    ['grave_cross', 2.4, 27.4, 1.5],
    ['grave_round', -5.8, 27.5, 1.6],
  ];
  for (const [kit, x, z, scale] of gateGraves) out.push(stand(kit, x, z, wobble(), scale));
  // Candles by the gate: the light pool of the graveyard.
  out.push(stand('candle_cluster', -1.9, 22.0, 0.3, 0.8));
  return out;
}

// ---------------------------------------------------------------------------
// Street props: wall lanterns every 8 to 10 m (see WALL_LANTERNS), curb clutter
// (doorstep pumpkins: see DOORSTEP_PUMPKINS)
// ---------------------------------------------------------------------------

/**
 * Wall bracket lanterns (wallLanterns.ts), alternating sides 8 to 11 m apart, so a
 * light pool falls every 8 to 12 m (art-style.md); the graveyard candles light the
 * start. Each hangs 1 m beside a ground floor door, on the plaster between the
 * doorway and the house's corner post, at the height of the door's head: [side, z].
 * The first one hangs 4.5 m ahead of the spawn, so it frames the right of the view
 * like in docs/concept/street.jpg. The last one glows in the fog past the street end.
 */
const WALL_LANTERNS: readonly [Side, number][] = [
  [1, 13.5],
  [-1, 3.5],
  [1, -6.5],
  [-1, -14.5],
  [1, -25.5],
];

/**
 * Clutter on the cobbles along each curb, so no 4 by 4 m patch of street floor is
 * left empty (art-style.md, Composition rules). One piece every `CURB_CLUTTER_PITCH`
 * meters per side, the sides offset by half a pitch, inner edges at
 * `CURB_CLUTTER_INNER`: the clear lane in the middle stays just under 4 m wide.
 */
const CURB_CLUTTER_PITCH = 3.5;

/** Clutter kits and scales, cycled along each curb. Graves only near the graveyard. */
const CURB_KITS: readonly [KitKey, number][] = [
  ['pumpkin', 0.55],
  ['fence_broken', 1.3],
  ['pumpkin_small', 0.6],
  ['pumpkin_jack', 0.42],
  ['coffin', 1.6],
  ['pumpkin', 0.5],
];
const GRAVEYARD_CURB_KITS: readonly [KitKey, number][] = [
  ['grave_round', 1.5],
  ['grave_cross', 1.3],
  ['pumpkin_small', 0.6],
];
/**
 * The right side has no stone cross: its slot falls 4 m ahead of the spawn, in the
 * first lantern's pool, where docs/concept/street.jpg shows only pumpkins. A plain
 * pumpkin of about the same footprint fills the curb there instead.
 */
const RIGHT_GRAVEYARD_CURB_KITS: readonly [KitKey, number][] = [
  ['grave_round', 1.5],
  ['pumpkin', 0.55],
  ['pumpkin_small', 0.6],
];
/** Clutter starting at or above this z uses the graveyard kits. */
const GRAVEYARD_CURB_FROM_Z = 12;

function curbClutter(side: Side): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  const random = rng(side > 0 ? 4242 : 2424);
  let i = side > 0 ? 0 : 3;
  for (let z = STREET.startZ - 0.9 - (side > 0 ? CURB_CLUTTER_PITCH / 2 : 0); z > STREET.endZ; z -= CURB_CLUTTER_PITCH, i += 1) {
    const kits = z < GRAVEYARD_CURB_FROM_Z ? CURB_KITS : side > 0 ? RIGHT_GRAVEYARD_CURB_KITS : GRAVEYARD_CURB_KITS;
    const [kit, scale] = kits[i % kits.length]!;
    // Long pieces lie along the curb (the fence runs along model x, the coffin along
    // model z); round ones get any turn. Every piece stays clear of the curb stones.
    const rotY =
      kit === 'fence_broken'
        ? Math.PI / 2 + (random() - 0.5) * 0.4
        : kit === 'coffin'
          ? (random() - 0.5) * 0.16
          : random() * Math.PI * 2;
    const x = side * (CURB_CLUTTER_INNER + halfWidthX(kit, scale, rotY));
    out.push(prop(kit, x, z + (random() - 0.5) * 0.6, rotY, scale));
  }
  return out;
}

/** Footprint half width of a prop at a scale, along X, for curb placement. */
function halfWidthX(kit: KitKey, scale: number, rotY: number): number {
  const { min, max } = KIT_BOUNDS[kit];
  const hx = ((max[0] - min[0]) / 2) * scale;
  const hz = ((max[2] - min[2]) / 2) * scale;
  return Math.abs(hx * Math.cos(rotY)) + Math.abs(hz * Math.sin(rotY));
}

/** Inner edge of curb clutter, measured from the center line. Under 2 m keeps the clear lane under 4 m. */
export const CURB_CLUTTER_INNER = 1.85;

function streetProps(): LayoutEntry[] {
  return [...curbClutter(1), ...curbClutter(-1)];
}

/** Everything but the wall lanterns and the doorstep pumpkins, which are derived from its walls and doors. */
const BASE_LAYOUT: readonly LayoutEntry[] = [
  ...groundEntries(),
  ...RIGHT_HOUSES.flatMap(houseEntries),
  ...LEFT_HOUSES.flatMap(houseEntries),
  ...endHouse(),
  ...graveyardEntries(),
  ...streetProps(),
];

const placed = (e: PlacedEntry): LayoutEntry => entry(e.kit, e.pos[0], e.pos[1], e.pos[2], e.rotY, e.scale);

const BASE_PLACED = parseLayout(BASE_LAYOUT, STREET_LAYOUT_BOUNDS);

/** The wall lanterns, hung on the ground floor walls at `WALL_LANTERNS`. Their brackets are built from them (wallLanterns.ts). */
const LANTERNS: readonly LayoutEntry[] = WALL_LANTERNS.map(([side, z]) => placed(wallLanternAt(BASE_PLACED, side, z)));

/**
 * Doorstep pumpkins (doorstepDressing.ts): a glowing jack o' lantern beside every
 * street door's steps, a plain pumpkin on the other side. The jack o' lanterns turn
 * half way toward the spawn, so their carved faces read down the street.
 */
const DOORSTEP_PUMPKINS: readonly LayoutEntry[] = doorstepDressing(
  [...BASE_PLACED, ...parseLayout(LANTERNS, STREET_LAYOUT_BOUNDS)],
  { groundY, faceToward: [SPAWN[0], SPAWN[2]] },
).map(placed);

/** The street, as plain layout entries. Validate with `parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS)`. */
export const STREET_LAYOUT: readonly LayoutEntry[] = [...BASE_LAYOUT, ...LANTERNS, ...DOORSTEP_PUMPKINS];
