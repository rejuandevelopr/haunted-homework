import { BufferGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import type { PaletteToken } from '../render/palette';

/**
 * Cobblestones and curb stones (docs/concept/street.jpg): large, chunky stones in a
 * running bond, each with its own ink outline, and a raised curb of long stones
 * along each side of the road.
 *
 * Every stone is the same low poly block: a flat top, a shallow bevel round it and
 * straight sides, standing on a dark gap floor. Seen from the street:
 * - The top is `stone-blue`. The bevel is `mist`, so each stone gets a pale rim.
 *   It slopes 32 degrees, under the ink pass's crease angle (37), so no line
 *   splits the top from its rim.
 * - The sides meet the bevel at a sharp angle, which the ink pass draws as the
 *   stone's outline. Sides are `night-navy` and the gap floor `ink-night`, so the
 *   gaps read as dark lines that thin out with distance, like the inked gaps in the
 *   concept, once the ink lines fade (postSettings.ts, ground fade).
 * - Curb stones have a `mist` top, so each road edge reads as a pale row of stones.
 *
 * Stones are generated in code (one instanced mesh per stone kind) from a seed, so
 * the street is the same on every load. Stones never overlap: each row is filled
 * left to right with a gap between neighbours, and rows are a gap apart.
 */

export interface CobbleStreet {
  /** Distance from the center line to the road edge (the street face of each curb). */
  readonly roadHalfWidth: number;
  /** z where the stones start (the larger z) and end. */
  readonly fromZ: number;
  readonly toZ: number;
  /** Height of the road base the stones stand on (the gap floor). */
  readonly baseY: number;
  /** Height of the cobble tops (where the player walks). */
  readonly topY: number;
  /** Height of the curb tops. */
  readonly curbTopY: number;
  readonly seed: number;
}

/** Cobble size in meters: the long side runs across the street. */
export const COBBLE_STONE = { minLength: 0.56, maxLength: 0.84, depth: 0.32, gap: 0.05 } as const;
/** Curb stone size in meters: the long side runs along the street. */
export const CURB_STONE = { width: 0.34, minLength: 1.1, maxLength: 1.6, gap: 0.05 } as const;
/** Bevel round each stone's top: how far it reaches in and how far it drops (32 degrees). */
export const STONE_BEVEL = { inset: 0.04, drop: 0.025 } as const;
/**
 * Largest random turn and tilt of a stone, in radians, and the random top height
 * change as a share of the stone height. Kept small: at a grazing view a stone a few
 * millimeters higher than its row shows a sliver of dark side, and strong jitter
 * broke the far rows up into dark dashes instead of even lines.
 */
const MAX_TURN = 0.025;
const MAX_TILT = 0.008;
const HEIGHT_JITTER = 0.03;

/** Geometry groups of a stone block, in order. */
export type StoneFace = 'top' | 'bevel' | 'side';
export const STONE_FACES: readonly StoneFace[] = ['top', 'bevel', 'side'];
export const STONE_FACE_TOKENS: Readonly<Record<StreetStoneKind, Readonly<Record<StoneFace, PaletteToken>>>> = {
  // Sides in night-navy, not ink-night: far rows shrink to pixel slivers of side,
  // and a softer dark keeps them from turning into black speckle.
  cobble: { top: 'stone-blue', bevel: 'mist', side: 'night-navy' },
  // Curbs are a paler row along each edge, like the concept: a mist top and a
  // stone-blue street face, so the step reads against the cobbles.
  curb: { top: 'mist', bevel: 'mist', side: 'stone-blue' },
};
/** The dark floor in the gaps between stones. */
export const GAP_FLOOR_TOKEN: PaletteToken = 'ink-night';

export type StreetStoneKind = 'cobble' | 'curb';

export interface StreetStone {
  readonly kind: StreetStoneKind;
  /** Center of the stone's base. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Size along x, y and z before the turn, in meters. */
  readonly sizeX: number;
  readonly sizeY: number;
  readonly sizeZ: number;
  readonly rotY: number;
  readonly tiltX: number;
  readonly tiltZ: number;
}

/** Deterministic random numbers (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stone lengths that fill `span` meters with `gap` between them, from `first` on. */
function fillRow(span: number, gap: number, first: number, random: () => number): number[] {
  const { minLength, maxLength } = COBBLE_STONE;
  const lengths: number[] = [];
  let left = span;
  let next = first;
  while (left > 1e-6) {
    let length = next;
    if (left <= maxLength) length = left;
    else if (left - length - gap < minLength) length = (left - gap) / 2;
    lengths.push(length);
    left -= length + gap;
    next = minLength + random() * (maxLength - minLength);
  }
  return lengths;
}

/** Every cobble and curb stone of a street. */
export function streetStones(street: CobbleStreet): StreetStone[] {
  const random = rng(street.seed);
  const jitter = (max: number): number => (random() - 0.5) * 2 * max;
  const out: StreetStone[] = [];
  const { depth, gap, minLength, maxLength } = COBBLE_STONE;
  const height = street.topY - street.baseY;
  const span = street.roadHalfWidth * 2 - gap * 2;

  // Rows across the street, a gap apart, from fromZ toward toZ.
  const pitch = depth + gap;
  for (let row = 0, z = street.fromZ - gap / 2 - depth / 2; z - depth / 2 >= street.toZ; row += 1, z -= pitch) {
    // Running bond: every other row starts with a half stone at the curb.
    const first = row % 2 === 0 ? minLength + random() * (maxLength - minLength) : 0.28 + random() * 0.14;
    let x = -street.roadHalfWidth + gap;
    for (const length of fillRow(span, gap, first, random)) {
      out.push({
        kind: 'cobble',
        x: x + length / 2,
        y: street.baseY,
        z,
        sizeX: length,
        sizeY: height * (1 + jitter(HEIGHT_JITTER)),
        sizeZ: depth,
        rotY: jitter(MAX_TURN),
        tiltX: jitter(MAX_TILT),
        tiltZ: jitter(MAX_TILT),
      });
      x += length + gap;
    }
  }

  // Curbs: long stones along each road edge, their street face on the road edge.
  const curbHeight = street.curbTopY - street.baseY;
  for (const side of [-1, 1]) {
    let z = street.fromZ;
    while (z > street.toZ + 1e-6) {
      let length = CURB_STONE.minLength + random() * (CURB_STONE.maxLength - CURB_STONE.minLength);
      const left = z - street.toZ;
      if (left - length - CURB_STONE.gap < CURB_STONE.minLength) length = left <= CURB_STONE.maxLength ? left : (left - CURB_STONE.gap) / 2;
      out.push({
        kind: 'curb',
        x: side * (street.roadHalfWidth + CURB_STONE.width / 2),
        y: street.baseY,
        z: z - length / 2,
        sizeX: CURB_STONE.width,
        sizeY: curbHeight * (1 + jitter(HEIGHT_JITTER / 4)),
        sizeZ: length,
        rotY: 0,
        tiltX: jitter(MAX_TILT / 2),
        tiltZ: 0,
      });
      z -= length + CURB_STONE.gap;
    }
  }
  return out;
}

/** Size of the shared block geometry of each kind; instances scale it to their own size. */
export function nominalStoneSize(kind: StreetStoneKind, street: CobbleStreet): Vector3 {
  return kind === 'cobble'
    ? new Vector3((COBBLE_STONE.minLength + COBBLE_STONE.maxLength) / 2, street.topY - street.baseY, COBBLE_STONE.depth)
    : new Vector3(CURB_STONE.width, street.curbTopY - street.baseY, (CURB_STONE.minLength + CURB_STONE.maxLength) / 2);
}

const _euler = new Euler(0, 0, 0, 'YXZ');
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();

/** World matrix that turns the nominal block of the stone's kind into this stone. */
export function stoneMatrix(stone: StreetStone, nominal: Vector3, target: Matrix4 = new Matrix4()): Matrix4 {
  _quat.setFromEuler(_euler.set(stone.tiltX, stone.rotY, stone.tiltZ, 'YXZ'));
  _pos.set(stone.x, stone.y, stone.z);
  _scale.set(stone.sizeX / nominal.x, stone.sizeY / nominal.y, stone.sizeZ / nominal.z);
  return target.compose(_pos, _quat, _scale);
}

/** World matrix of the gap floor: a unit box under the whole cobbled road. */
export function gapFloorMatrix(street: CobbleStreet, target: Matrix4 = new Matrix4()): Matrix4 {
  const thickness = 0.02;
  // Its top sits 4 mm over the road base, so the two never fight for depth.
  const top = street.baseY + 0.004;
  return target.makeScale(street.roadHalfWidth * 2, thickness, street.fromZ - street.toZ).setPosition(0, top - thickness / 2, (street.fromZ + street.toZ) / 2);
}

/**
 * A chunky stone block: base centered on the origin at y = 0, `size` across.
 * Flat shaded (no shared vertices), no bottom face. Groups in `STONE_FACES` order.
 */
export function stoneBlockGeometry(size: Vector3, inset: number = STONE_BEVEL.inset, drop: number = STONE_BEVEL.drop): BufferGeometry {
  const a = size.x / 2;
  const c = size.z / 2;
  const h = size.y;
  // Corner rings, counter clockwise seen from above.
  const ring = (rx: number, rz: number, y: number): Vector3[] => [
    new Vector3(rx, y, rz),
    new Vector3(rx, y, -rz),
    new Vector3(-rx, y, -rz),
    new Vector3(-rx, y, rz),
  ];
  const inner = ring(a - inset, c - inset, h);
  const outer = ring(a, c, h - drop);
  const bottom = ring(a, c, 0);
  const center = new Vector3(0, h / 2, 0);

  const positions: number[] = [];
  const _e1 = new Vector3();
  const _e2 = new Vector3();
  const _n = new Vector3();
  const _hint = new Vector3();
  /** Two triangles, wound so the face points away from the block center (`up` for the top). */
  const quad = (p: readonly Vector3[], up = false): void => {
    _n.crossVectors(_e1.subVectors(p[1]!, p[0]!), _e2.subVectors(p[2]!, p[0]!));
    if (up) _hint.set(0, 1, 0);
    else _hint.copy(p[0]!).add(p[1]!).add(p[2]!).add(p[3]!).multiplyScalar(0.25).sub(center);
    const order = _n.dot(_hint) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) positions.push(p[i]!.x, p[i]!.y, p[i]!.z);
  };

  quad(inner, true);
  const topCount = positions.length / 3;
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    quad([inner[i]!, inner[j]!, outer[j]!, outer[i]!]);
  }
  const bevelCount = positions.length / 3 - topCount;
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    quad([outer[i]!, outer[j]!, bottom[j]!, bottom[i]!]);
  }
  const sideCount = positions.length / 3 - topCount - bevelCount;

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.addGroup(0, topCount, 0);
  geometry.addGroup(topCount, bevelCount, 1);
  geometry.addGroup(topCount + bevelCount, sideCount, 2);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
