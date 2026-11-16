import { Matrix4, Vector3 } from 'three';
import { GROUND_FLOOR_MAX_Y } from './facadeDetails';
import { KIT_BOUNDS } from './kitBounds';
import type { KitKey } from './kitRegistry';
import { entryMatrix, type PlacedEntry } from './layout';

/**
 * Wall bracket lanterns (docs/concept/street.jpg): a KayKit hanging lantern on an
 * iron bracket fixed to a house wall, so the warm pools sit on the walls and the
 * sidewalk instead of on free-standing posts in the street.
 *
 * A layout places the lantern (`WALL_LANTERN_KIT`) with `wallLanternAt`, which
 * finds the ground floor wall module at a spot and hangs the lantern `reach` meters
 * out from its street face. The bracket itself is derived from the lantern entry
 * (`wallBrackets`), so any layout that places the kit gets one: it reaches back
 * along the entry's model -X to the wall it was hung from and follows that wall's
 * lean. The parts are unit boxes, one instanced mesh in `BRACKET_TOKEN` (SceneBuilder
 * `buildWallBrackets`).
 *
 * The lantern hangs plumb (no lean), under the jutting upper story.
 */

export const WALL_LANTERN_KIT: KitKey = 'lantern_bracket';

/** Iron, like the lantern's own frame (atlas remap `lantern`: dark iron to ink-night). */
export const BRACKET_TOKEN = 'ink-night' as const;

/** Wall modules a bracket can be fixed to: half timbered modules whose street face is model x 0.5. */
export const BRACKET_WALL_KITS: readonly KitKey[] = [
  'wall_timber_door',
  'wall_timber_cross',
  'wall_timber_diagonal',
  'wall_timber_rail',
  'wall_timber_window',
];

/** Model x of the street face of `BRACKET_WALL_KITS` at scale 1. */
const FACE_X = 0.5;

/** Model y of the top of the lantern's ring (scale 1): it hangs from the arm there. */
const HOOK_Y = KIT_BOUNDS.lantern_bracket.max[1];

/** Model y of the middle of the lantern's glass (scale 1), where the flame burns (glass y -1.14 to -0.80). */
export const WALL_LANTERN_FLAME_Y = -0.97;

/** Lantern size and where it hangs, in meters. */
export const WALL_LANTERN = {
  /** About 0.38 m wide and 0.56 m tall without its ring, hand-sized next to a 2.25 m door. */
  scale: 0.6,
  /** Wall face to the lantern's ring, level: the lantern's wall side clears the wall by 0.4 m. */
  reach: 0.62,
  /** Arm height over the wall base: under the 3 m jetty, the lantern's bottom over head height. */
  armY: 2.8,
} as const;

/**
 * Where the lantern's point light (render/lanternLights.ts) sits, from its flame:
 * `out` meters toward the street and `down` meters lower. At the flame it would sit
 * 0.65 m from the wall and burn a blown out disc into the plaster (light falls off
 * with distance squared) and light the lantern's own frame from inside. Out here the
 * wall is about 1.85 m away, like the old street lamps, so the wall gets a round pool
 * centered on the lantern (drawn as hard bands, render/lanternLights.ts
 * `DEFAULT_WALL_POOLS`); a little lower, so the jutting story above gets less of it.
 */
export const WALL_LANTERN_LIGHT = { out: 1.2, down: 0.4 } as const;

/** Bracket part sizes, in meters. */
export const BRACKET = {
  /** Horizontal arm: square bar, running `tip` past the ring. */
  arm: { height: 0.05, width: 0.045, tip: 0.1 },
  /** Wall plate on the face, from `below` the arm to `above` it. */
  plate: { above: 0.12, below: 0.48, width: 0.1, depth: 0.04 },
  /** Diagonal brace from the plate's foot to the arm, at `at` of the reach. */
  brace: { thickness: 0.04, width: 0.035, at: 0.7, foot: 0.05 },
  /** Knob curling down at the arm's tip. */
  knob: { size: 0.06, drop: 0.05 },
} as const;

export type BracketPartKind = 'plate' | 'arm' | 'brace' | 'knob';

export interface BracketPart {
  readonly kind: BracketPartKind;
  /** World matrix of a unit box centered on the origin. */
  readonly matrix: Matrix4;
}

const UP = new Vector3(0, 1, 0);
const _wall = new Matrix4();
const _inverse = new Matrix4();
const _a = new Vector3();
const _b = new Vector3();
const _local = new Vector3();

/** Horizontal outward direction (model +X after the turn) of an entry. */
function outwardOf(rotY: number, target: Vector3): Vector3 {
  return target.set(Math.cos(rotY), 0, -Math.sin(rotY));
}

/**
 * Point on a wall's street face at model z `along` (scale 1) and world height `y`,
 * following the wall's lean. Writes it into `target` and returns the face's up
 * direction (unit, tilted with the lean) in `up`.
 */
function facePointAt(wall: PlacedEntry, along: number, y: number, target: Vector3, up: Vector3): Vector3 {
  entryMatrix(wall, _wall);
  _a.set(FACE_X, 0, along).applyMatrix4(_wall);
  _b.set(FACE_X, 1, along).applyMatrix4(_wall);
  up.subVectors(_b, _a);
  const t = (y - _a.y) / up.y;
  target.copy(_a).addScaledVector(up, t);
  up.normalize();
  return target;
}

/** True if a wall is a ground floor module facing the street (its outer face turned to ±X). */
function isStreetWall(entry: PlacedEntry): boolean {
  return BRACKET_WALL_KITS.includes(entry.kit) && entry.pos[1] < GROUND_FLOOR_MAX_Y && Math.abs(Math.sin(entry.rotY)) < 0.01;
}

/**
 * The lantern entry for a bracket on the ground floor street wall of `side` (-1 left,
 * +1 right) whose span holds world `z`. Throws if no such wall exists.
 */
export function wallLanternAt(entries: readonly PlacedEntry[], side: -1 | 1, z: number): PlacedEntry {
  for (const wall of entries) {
    if (!isStreetWall(wall) || Math.sign(wall.pos[0]) !== side) continue;
    entryMatrix(wall, _wall);
    // World z runs linearly with model z along the face; solve for the model z of `z`.
    const z0 = _a.set(FACE_X, 0, 0).applyMatrix4(_wall).z;
    const z1 = _b.set(FACE_X, 0, 1).applyMatrix4(_wall).z;
    const along = (z - z0) / (z1 - z0);
    if (Math.abs(along) > 0.5) continue;
    return wallLantern(wall, along);
  }
  throw new Error(`No ground floor street wall on side ${side} at z ${z} for a wall lantern.`);
}

/** The lantern entry for a bracket on `wall` at model z `along` (scale 1). */
export function wallLantern(wall: PlacedEntry, along: number): PlacedEntry {
  const up = new Vector3();
  const mount = facePointAt(wall, along, wall.pos[1] + WALL_LANTERN.armY, new Vector3(), up);
  const out = outwardOf(wall.rotY, new Vector3());
  const ring = mount.addScaledVector(out, WALL_LANTERN.reach);
  // The ring's top sits on the arm's middle line, so the ring passes through the arm.
  const { scale } = WALL_LANTERN;
  return { kit: WALL_LANTERN_KIT, pos: [ring.x, ring.y - HOOK_Y * scale, ring.z], rotY: wall.rotY, rotZ: 0, scale };
}

/** Where a lantern's ring meets the arm: its hook point. */
export function wallLanternHook(lantern: PlacedEntry, target: Vector3 = new Vector3()): Vector3 {
  return target.set(lantern.pos[0], lantern.pos[1] + HOOK_Y * lantern.scale, lantern.pos[2]);
}

/**
 * The wall a bracket lantern hangs from: a `BRACKET_WALL_KITS` entry whose street
 * face passes through the bracket's mount point (`reach` back from the hook).
 * Returns it with the mount's model z, or null.
 */
export function bracketWall(lantern: PlacedEntry, entries: readonly PlacedEntry[]): { wall: PlacedEntry; along: number } | null {
  const mount = wallLanternHook(lantern).addScaledVector(outwardOf(lantern.rotY, new Vector3()), -WALL_LANTERN.reach);
  for (const wall of entries) {
    if (!BRACKET_WALL_KITS.includes(wall.kit)) continue;
    _inverse.copy(entryMatrix(wall, _wall)).invert();
    _local.copy(mount).applyMatrix4(_inverse);
    // 2 cm (model) of slack around the face for rounding in the layout.
    if (Math.abs(_local.x - FACE_X) < 0.02 && Math.abs(_local.z) <= 0.5 && _local.y >= 0 && _local.y <= 1) {
      return { wall, along: _local.z };
    }
  }
  return null;
}

/** A unit box placed by an origin, three axes (unit, orthogonal) and a size. */
function box(center: Vector3, x: Vector3, y: Vector3, size: readonly [number, number, number]): Matrix4 {
  const z = new Vector3().crossVectors(x, y);
  return new Matrix4()
    .makeBasis(x.clone().multiplyScalar(size[0]), y.clone().multiplyScalar(size[1]), z.multiplyScalar(size[2]))
    .setPosition(center);
}

/**
 * Iron bracket parts for every `WALL_LANTERN_KIT` entry: a plate on the wall face
 * (tilted with its lean), a level arm out to the lantern's ring, a diagonal brace
 * and a knob at the tip. Lanterns with no wall behind them get a plumb plate.
 */
export function wallBrackets(entries: readonly PlacedEntry[]): BracketPart[] {
  const out: BracketPart[] = [];
  const { arm, plate, brace, knob } = BRACKET;
  for (const lantern of entries) {
    if (lantern.kit !== WALL_LANTERN_KIT) continue;
    const hook = wallLanternHook(lantern);
    const outward = outwardOf(lantern.rotY, new Vector3());
    const up = new Vector3();
    const mount = new Vector3();
    const found = bracketWall(lantern, entries);
    if (found) facePointAt(found.wall, found.along, hook.y, mount, up);
    else {
      mount.copy(hook).addScaledVector(outward, -WALL_LANTERN.reach);
      up.copy(UP);
    }
    // Face normal: outward from the wall, tilted with it.
    const normal = new Vector3().crossVectors(up, new Vector3().crossVectors(outward, up)).normalize();
    const reach = hook.clone().sub(mount).dot(outward);

    // Plate: flat on the face, its back on the face plane.
    const plateCenter = mount
      .clone()
      .addScaledVector(up, (plate.above - plate.below) / 2)
      .addScaledVector(normal, plate.depth / 2);
    out.push({ kind: 'plate', matrix: box(plateCenter, normal, up, [plate.depth, plate.above + plate.below, plate.width]) });

    // Arm: level, from inside the plate to past the ring.
    const armStart = mount.clone().addScaledVector(normal, plate.depth / 2);
    const armEnd = hook.clone().addScaledVector(outward, arm.tip);
    const armLength = armEnd.clone().sub(armStart).dot(outward);
    const armCenter = armStart.clone().addScaledVector(outward, armLength / 2);
    armCenter.y = hook.y;
    out.push({ kind: 'arm', matrix: box(armCenter, outward.clone(), UP.clone(), [armLength, arm.height, arm.width]) });

    // Brace: from the plate's foot up to the arm's underside.
    const foot = mount
      .clone()
      .addScaledVector(up, -plate.below + brace.foot)
      .addScaledVector(normal, plate.depth);
    const top = mount.clone().addScaledVector(outward, reach * brace.at);
    top.y = hook.y - arm.height / 2;
    const span = top.clone().sub(foot);
    const length = span.length();
    const along = span.divideScalar(length);
    const side = new Vector3().crossVectors(along, UP).normalize();
    const braceUp = new Vector3().crossVectors(side, along);
    const braceCenter = foot.clone().addScaledVector(along, length / 2);
    out.push({ kind: 'brace', matrix: box(braceCenter, along, braceUp, [length + brace.thickness / 2, brace.thickness, brace.width]) });

    // Knob: a small block curling down at the tip.
    const knobCenter = armEnd.clone().addScaledVector(outward, -knob.size / 2);
    knobCenter.y = hook.y - knob.drop / 2;
    out.push({ kind: 'knob', matrix: box(knobCenter, outward.clone(), UP.clone(), [knob.size, knob.size + knob.drop, knob.size]) });
  }
  return out;
}
