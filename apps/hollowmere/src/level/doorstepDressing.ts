import { Matrix4, Vector3 } from 'three';
import { COLLIDER_BOUNDS } from './colliders';
import { DOOR_KIT, DOORSTEP_STEPS, GROUND_FLOOR_MAX_Y } from './facadeDetails';
import { KIT_BOUNDS, type KitBounds } from './kitBounds';
import { getKitEntry, type KitKey } from './kitRegistry';
import { entryMatrix, type PlacedEntry } from './layout';

/**
 * Doorstep pumpkins (docs/concept/street.jpg): a big carved jack o' lantern on one
 * side of every ground floor street door, a plain pumpkin on the other, sometimes a
 * small one in front. They are derived from the door entries of a layout, so any
 * layout that places `DOOR_KIT` on the ground floor gets them: layout producers
 * append `doorstepDressing(parsedEntries)` to their entries.
 *
 * The jack o' lantern stands beside the doorstep (facadeDetails.ts), never on it or
 * in front of it, so the steps' walk path stays clear (its bulge only overhangs the
 * low step's side by `JACK_STEP_OVERLAP`). Its carved face glows through
 * the `pumpkin` atlas remap, and it throws a small warm pool on the steps and stones
 * (SceneBuilder `GLOW_POOLS`).
 */

export interface DoorstepPiece {
  readonly kit: KitKey;
  readonly scale: number;
  /** Distance of the footprint center from the street face, in meters. */
  readonly out: number;
}

/** The jack o' lantern: about 0.7 m across and 0.6 m tall, knee high next to the steps. */
export const DOORSTEP_JACK: DoorstepPiece = { kit: 'pumpkin_jack', scale: 0.46, out: 0.45 };
/** The plain pumpkin on the other side of the door. */
export const DOORSTEP_PUMPKIN: DoorstepPiece & { readonly along: number } = { kit: 'pumpkin', scale: 0.5, out: 0.5, along: 1 };
/** The small pumpkin toward the street, on the plain pumpkin's side, on some doors. */
export const DOORSTEP_SMALL: DoorstepPiece & { readonly along: number; readonly share: number } = {
  kit: 'pumpkin_small',
  scale: 0.5,
  out: 0.9,
  along: 1.35,
  share: 0.6,
};
/**
 * How far the jack o' lantern's footprint reaches over the side of the low doorstep.
 * Its bulge sits above the low step's top, so nothing shows, and its collider box
 * closes against the step's: a narrow notch between the two boxes could pinch the
 * player's capsule.
 */
export const JACK_STEP_OVERLAP = 0.04;
/** Gap the jack o' lantern keeps to other props and lights when picking a side. */
const CLEARANCE = 0.05;
/**
 * The plain pumpkins may touch a lamp post's base (their boxes overlap this much at
 * most; they are round, so the corners never meet). A pumpkin there also fills the
 * pocket between the post and the doorstep, which is narrower than the player's
 * capsule and would pinch it.
 */
const PUMPKIN_CLEARANCE = -0.03;
/** Props and lights reaching below this height (meters) can stand in a pumpkin's way. */
const BLOCKER_MAX_BOTTOM = 1;

/** Widest doorstep, half width: the jack o' lantern stands just past it. */
const STEP_HALF_WIDTH = Math.max(...DOORSTEP_STEPS.map((step) => step.width)) / 2;

/** Footprint half size of a piece (largest of its x and z, so any turn fits). */
function halfSize(piece: DoorstepPiece): number {
  const { min, max } = KIT_BOUNDS[piece.kit];
  return (Math.max(max[0] - min[0], max[2] - min[2]) / 2) * piece.scale;
}

/** Distance of the jack o' lantern's center from the door center, along the wall. */
export const JACK_ALONG = STEP_HALF_WIDTH - JACK_STEP_OVERLAP + halfSize(DOORSTEP_JACK);

export interface DoorstepDressingOptions {
  /** Ground height at (x, z), where the pumpkins stand. Default: the door's base height. */
  readonly groundY?: (x: number, z: number) => number;
  /**
   * Point (x, z) the jack o' lanterns turn half way toward from the street, so their
   * faces read from there (the spawn). Default: they face straight out.
   */
  readonly faceToward?: readonly [number, number];
}

/** Deterministic 0..1 number from a position and a counter, so the same pumpkins appear on every load. */
function hash(pos: readonly number[], n: number): number {
  const s = Math.sin(pos[0]! * 12.9898 + pos[1]! * 78.233 + pos[2]! * 37.719 + n * 19.19) * 43758.5453;
  return s - Math.floor(s);
}

interface Box2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const _matrix = new Matrix4();
const _corner = new Vector3();

/** Ground footprint of an entry from model bounds (collider bounds for lamp posts: the arm passes overhead). */
function footprint(entry: PlacedEntry, bounds: KitBounds): Box2 & { minY: number } {
  entryMatrix(entry, _matrix);
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let i = 0; i < 8; i += 1) {
    const { min, max } = bounds;
    _corner.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]).applyMatrix4(_matrix);
    box.minX = Math.min(box.minX, _corner.x);
    box.maxX = Math.max(box.maxX, _corner.x);
    box.minY = Math.min(box.minY, _corner.y);
    box.minZ = Math.min(box.minZ, _corner.z);
    box.maxZ = Math.max(box.maxZ, _corner.z);
  }
  return box;
}

function overlaps(a: Box2, b: Box2, clearance: number): boolean {
  return a.minX < b.maxX + clearance && a.maxX > b.minX - clearance && a.minZ < b.maxZ + clearance && a.maxZ > b.minZ - clearance;
}

/** Entry for a piece whose ground footprint center lands on (x, z), whatever the model's pivot. */
function placePiece(piece: DoorstepPiece, x: number, y: number, z: number, rotY: number): PlacedEntry {
  const { min, max } = KIT_BOUNDS[piece.kit];
  const cx = ((min[0] + max[0]) / 2) * piece.scale;
  const cz = ((min[2] + max[2]) / 2) * piece.scale;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return { kit: piece.kit, pos: [x - (cx * c + cz * s), y, z - (-cx * s + cz * c)], rotY, rotZ: 0, scale: piece.scale };
}

/** Pumpkins for every ground floor street door of `entries`, in door order. */
export function doorstepDressing(entries: readonly PlacedEntry[], options: DoorstepDressingOptions = {}): PlacedEntry[] {
  const blockers = entries
    .filter((entry) => {
      const { category } = getKitEntry(entry.kit);
      return category === 'prop' || category === 'light';
    })
    .map((entry) => footprint(entry, COLLIDER_BOUNDS[entry.kit] ?? KIT_BOUNDS[entry.kit]))
    .filter((box) => box.minY < BLOCKER_MAX_BOTTOM);
  const out: PlacedEntry[] = [];
  const face = new Vector3();

  for (const door of entries) {
    if (door.kit !== DOOR_KIT || door.pos[1] >= GROUND_FLOOR_MAX_Y) continue;
    // Base of the street face (model +X), and the wall's outward and along directions after its turn.
    face.set(0.5, 0, 0).applyMatrix4(entryMatrix(door, _matrix));
    const ox = Math.cos(door.rotY);
    const oz = -Math.sin(door.rotY);
    const ax = Math.sin(door.rotY);
    const az = Math.cos(door.rotY);
    const at = (piece: DoorstepPiece, along: number): [number, number] => [face.x + ox * piece.out + ax * along, face.z + oz * piece.out + az * along];
    const ground = (x: number, z: number): number => options.groundY?.(x, z) ?? door.pos[1];
    const free = (piece: DoorstepPiece, along: number): boolean => {
      const [x, z] = at(piece, along);
      const h = halfSize(piece);
      const box = { minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h };
      const clearance = piece === DOORSTEP_JACK ? CLEARANCE : PUMPKIN_CLEARANCE;
      return (
        !blockers.some((blocker) => overlaps(box, blocker, clearance)) &&
        !out.some((placed) => overlaps(box, footprint(placed, KIT_BOUNDS[placed.kit]), CLEARANCE))
      );
    };

    // The jack o' lantern's side is picked by position, unless a lamp post or prop stands there.
    const preferred = hash(door.pos, 1) > 0.5 ? 1 : -1;
    const side = [preferred, -preferred].find((s) => free(DOORSTEP_JACK, s * JACK_ALONG));
    if (side === undefined) continue;

    const [jx, jz] = at(DOORSTEP_JACK, side * JACK_ALONG);
    // Its carved face is model +Z. Straight out is rotY + 90 degrees; turn half way toward `faceToward`.
    let dx = ox;
    let dz = oz;
    if (options.faceToward) {
      const tx = options.faceToward[0] - jx;
      const tz = options.faceToward[1] - jz;
      const length = Math.hypot(tx, tz);
      if (length > 1e-6 && tx * ox + tz * oz > 0) {
        dx += tx / length;
        dz += tz / length;
      }
    }
    const wobble = (hash(door.pos, 2) - 0.5) * 0.3;
    out.push(placePiece(DOORSTEP_JACK, jx, ground(jx, jz), jz, Math.atan2(dx, dz) + wobble));

    const other = -side;
    if (free(DOORSTEP_PUMPKIN, other * DOORSTEP_PUMPKIN.along)) {
      const [px, pz] = at(DOORSTEP_PUMPKIN, other * DOORSTEP_PUMPKIN.along);
      out.push(placePiece(DOORSTEP_PUMPKIN, px, ground(px, pz), pz, hash(door.pos, 3) * Math.PI * 2));
    }
    if (hash(door.pos, 4) < DOORSTEP_SMALL.share && free(DOORSTEP_SMALL, other * DOORSTEP_SMALL.along)) {
      const [sx, sz] = at(DOORSTEP_SMALL, other * DOORSTEP_SMALL.along);
      out.push(placePiece(DOORSTEP_SMALL, sx, ground(sx, sz), sz, hash(door.pos, 5) * Math.PI * 2));
    }
  }
  return out;
}
