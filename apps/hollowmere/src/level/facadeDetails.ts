import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { PaletteToken } from '../render/palette';
import type { KitKey } from './kitRegistry';
import { entryMatrix, type PlacedEntry } from './layout';

/**
 * Facade details that the Kenney plaster modules lack (docs/concept/street.jpg):
 * plank door leaves in the square doorways, stone doorsteps in front of street
 * doors, stone patches on plain plaster walls and window bars on the shutter
 * windows. They follow their wall entry,
 * so any layout that places those kits gets them, and each kind is one instanced
 * box mesh (see SceneBuilder `buildFacadeDetails`).
 *
 * Boxes are unit cubes centered on the origin; a detail's matrix scales and places
 * one. Model space here means the wall module at scale 1: the street face is
 * x = 0.5, the plaster panel spans x 0.42 to 0.48, the module is 1 m wide in z.
 */

export type FacadeDetailKind = 'door-back' | 'door-plank' | 'doorstep' | 'wall-stone' | 'window-bar';

/**
 * Palette token of each detail kind. Doors and window bars are dark timber, steps
 * stone-blue. Wall stones are mist (the palette's lit stone tone), so the patches
 * read against the stone-blue plaster and the wall stays cool.
 */
export const FACADE_DETAIL_TOKENS: Readonly<Record<FacadeDetailKind, PaletteToken>> = {
  'door-back': 'ink-night',
  'door-plank': 'night-navy',
  doorstep: 'stone-blue',
  'wall-stone': 'mist',
  'window-bar': 'night-navy',
};

/** Detail kinds that block the player. */
export const SOLID_FACADE_DETAILS: readonly FacadeDetailKind[] = ['doorstep'];

/**
 * Detail kinds lit by the flat ground light pools (render/lightPools.ts), like the
 * cobbles: the doorsteps catch the pools of the jack o' lanterns beside them.
 */
export const LIGHT_POOL_FACADE_DETAILS: readonly FacadeDetailKind[] = ['doorstep'];

/** Kit that gets a plank door leaf and, on the ground floor, a doorstep. */
export const DOOR_KIT: KitKey = 'wall_timber_door';
/** Kit that gets stone patches on the ground floor. */
export const STONE_WALL_KIT: KitKey = 'wall_timber_rail';
/** Kit whose glass gets window bars, so it reads as a small paned window. */
export const SHUTTER_KIT: KitKey = 'wall_timber_shutters';

/**
 * Window bars of `SHUTTER_KIT`, in model space. Its glass is on the -X face
 * (x 0.39, z ±0.22, y 0.31 to 0.69), which the layout turns toward the street,
 * so the bars sit just in front of it at x 0.38: one upright, two crossbars.
 */
const SHUTTER_BARS = { x: 0.38, depth: 0.01, bar: 0.024, halfZ: 0.23, minY: 0.3, maxY: 0.7 } as const;

/** Doorway opening of `DOOR_KIT` in model space (measured with scripts/inspect-atlas.mjs --boxes). */
const DOORWAY = { halfZ: 0.2, top: 0.75 } as const;
/** Planks per door leaf. Small gaps between them show the dark back plate, so each plank gets an ink line. */
const PLANKS = 3;
const PLANK_GAP = 0.006;

/** Doorstep: two stone steps in front of the door, in meters (world size, independent of the module scale). */
export const DOORSTEP_STEPS: readonly { readonly width: number; readonly depth: number; readonly top: number }[] = [
  { width: 1.3, depth: 0.5, top: 0.24 },
  { width: 1.1, depth: 0.26, top: 0.38 },
];
/** Steps start this far inside the wall, so no gap shows at the facade. */
const STEP_INSET = 0.1;

/** Entries whose base is below this height (meters) stand on the ground floor. */
export const GROUND_FLOOR_MAX_Y = 0.5;

/** Stone patches per plain wall module, and the area they may cover (model space, between the corner posts, above the rail). */
const STONES_PER_WALL = 3;
const STONE_AREA = { minZ: -0.37, maxZ: 0.37, minY: 0.47, maxY: 0.9 } as const;
/**
 * Stones stand 2 cm (model) proud of the plaster face (x 0.48), about 6 cm at
 * the street scale: a real depth step on every side, so the ink pass draws a
 * closed outline round each stone, like the concept.
 */
const STONE_X = 0.49;
const STONE_DEPTH = 0.02;

export interface FacadeDetail {
  readonly kind: FacadeDetailKind;
  /** World matrix of a unit box. */
  readonly matrix: Matrix4;
}

/** Deterministic 0..1 numbers from a position and a counter, so the same details appear on every load. */
function hash(pos: readonly number[], n: number): number {
  const s = Math.sin(pos[0]! * 12.9898 + pos[1]! * 78.233 + pos[2]! * 37.719 + n * 19.19) * 43758.5453;
  return s - Math.floor(s);
}

const _box = new Matrix4();
const _wall = new Matrix4();
const _quat = new Quaternion();
const _euler = new Euler();
const _pos = new Vector3();
const _size = new Vector3();

/** A box in the wall's model space (scale 1), placed with the wall's full matrix (lean included). */
function modelBox(wall: Matrix4, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): Matrix4 {
  _box.makeScale(sx, sy, sz).setPosition(cx, cy, cz);
  return new Matrix4().multiplyMatrices(wall, _box);
}

function doorLeaf(entry: PlacedEntry, wall: Matrix4, out: FacadeDetail[]): void {
  const width = DOORWAY.halfZ * 2;
  out.push({ kind: 'door-back', matrix: modelBox(wall, 0.432, DOORWAY.top / 2, 0, 0.012, DOORWAY.top, width + 0.02) });
  const plank = (width - PLANK_GAP * (PLANKS - 1)) / PLANKS;
  for (let i = 0; i < PLANKS; i += 1) {
    const z = -DOORWAY.halfZ + plank / 2 + i * (plank + PLANK_GAP);
    // Planks are a hair different in depth, so they read as separate boards.
    const x = 0.452 + (hash(entry.pos, i) - 0.5) * 0.006;
    out.push({ kind: 'door-plank', matrix: modelBox(wall, x, DOORWAY.top / 2, z, 0.02, DOORWAY.top, plank) });
  }
}

/**
 * Doorsteps stand level on the ground (only the wall's turn, not its lean), against
 * the base of the street face. Sizes are in meters.
 */
function doorstep(entry: PlacedEntry, wall: Matrix4, out: FacadeDetail[]): void {
  // Base of the street face, where it meets the ground.
  const face = new Vector3(0.5, 0, 0).applyMatrix4(wall);
  // Model +X (outward from the house) after the turn.
  const ox = Math.cos(entry.rotY);
  const oz = -Math.sin(entry.rotY);
  _quat.setFromEuler(_euler.set(0, entry.rotY, 0));
  for (const step of DOORSTEP_STEPS) {
    const along = (step.depth - STEP_INSET) / 2;
    _pos.set(face.x + ox * along, entry.pos[1] + step.top / 2, face.z + oz * along);
    _size.set(step.depth + STEP_INSET, step.top, step.width);
    out.push({ kind: 'doorstep', matrix: new Matrix4().compose(_pos, _quat, _size) });
  }
}

function stonePatches(entry: PlacedEntry, wall: Matrix4, out: FacadeDetail[]): void {
  for (let i = 0; i < STONES_PER_WALL; i += 1) {
    const w = 0.15 + hash(entry.pos, 10 + i) * 0.09;
    const h = 0.08 + hash(entry.pos, 20 + i) * 0.04;
    const z = STONE_AREA.minZ + w / 2 + hash(entry.pos, 30 + i) * (STONE_AREA.maxZ - STONE_AREA.minZ - w);
    // One stone per band, so stones never overlap.
    const band = (STONE_AREA.maxY - STONE_AREA.minY) / STONES_PER_WALL;
    const y = STONE_AREA.minY + band * (i + 0.5) + (hash(entry.pos, 40 + i) - 0.5) * (band - h) * 0.8;
    out.push({ kind: 'wall-stone', matrix: modelBox(wall, STONE_X, y, z, STONE_DEPTH, Math.min(h, band * 0.85), w) });
  }
}

function windowBars(wall: Matrix4, out: FacadeDetail[]): void {
  const { x, depth, bar, halfZ, minY, maxY } = SHUTTER_BARS;
  const height = maxY - minY;
  out.push({ kind: 'window-bar', matrix: modelBox(wall, x, (minY + maxY) / 2, 0, depth, height, bar) });
  for (const f of [1 / 3, 2 / 3]) {
    out.push({ kind: 'window-bar', matrix: modelBox(wall, x, minY + height * f, 0, depth, bar, halfZ * 2) });
  }
}

/** Every facade detail of a layout, in layout order. */
export function facadeDetails(entries: readonly PlacedEntry[]): FacadeDetail[] {
  const out: FacadeDetail[] = [];
  for (const entry of entries) {
    if (entry.kit !== DOOR_KIT && entry.kit !== STONE_WALL_KIT && entry.kit !== SHUTTER_KIT) continue;
    entryMatrix(entry, _wall);
    const ground = entry.pos[1] < GROUND_FLOOR_MAX_Y;
    if (entry.kit === SHUTTER_KIT) {
      windowBars(_wall, out);
    } else if (entry.kit === DOOR_KIT) {
      doorLeaf(entry, _wall, out);
      if (ground) doorstep(entry, _wall, out);
    } else if (ground) {
      stonePatches(entry, _wall, out);
    }
  }
  return out;
}

/** World matrices of the solid details (unit boxes), for the colliders. */
export function solidFacadeBoxes(entries: readonly PlacedEntry[]): Matrix4[] {
  return facadeDetails(entries)
    .filter((detail) => SOLID_FACADE_DETAILS.includes(detail.kind))
    .map((detail) => detail.matrix);
}
