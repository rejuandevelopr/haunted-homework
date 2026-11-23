// Bell Tower bells (game-design.md, zone 4; zone4-boss.jpg): a cast bell hanging from a timber beam across an
// arch, built in code from a lathe profile, a few tori and boxes (no model file). One merged mesh per palette
// token, all on the shared toon material, so a bell costs 3 draws and its beam 1. The bell hangs from a `pivot`
// group at the beam, so a later task can swing it. Built once with the Bell Tower world.
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paletteHex, type PaletteToken } from '../render/palette';
import { getToonMaterial } from '../render/toonMaterials';

export type BellId = 'left' | 'right' | 'far';

/**
 * Where a bell hangs. (`x`, `y`, `z`) is the middle of the beam it hangs from, `rotY` turns the beam's own
 * length (+X at 0) round, and `scale` sizes the bell (1 is a 1.6 m wide mouth, 1.3 m of body under a 0.25 m
 * hook). The beam is `beamLength` meters long and does not scale with the bell.
 */
export interface BellPlacement {
  readonly id: BellId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly scale: number;
  readonly beamLength: number;
}

/** Bell body at scale 1, in meters: the mouth's radius and the height of the shell. */
export const BELL_MOUTH_RADIUS = 0.8;
export const BELL_BODY_HEIGHT = 1.3;
/** Beam center to the crown of the bell (the hook), in meters at scale 1. */
export const BELL_HOOK = 0.25;
/** Beam center to the lip of the bell, in meters at scale 1. */
export const BELL_DROP = BELL_HOOK + BELL_BODY_HEIGHT;
/** Beam cross section (square), in meters. */
export const BEAM_SIZE = 0.3;

/** Shell profile as [radius, height] pairs: the inside from the crown down to the lip, then the outside back up. */
export const BELL_PROFILE: readonly (readonly [number, number])[] = [
  [0.0, 1.18],
  [0.2, 1.12],
  [0.33, 0.95],
  [0.44, 0.7],
  [0.56, 0.4],
  [0.68, 0.12],
  [0.72, 0.0],
  [0.8, 0.0],
  [0.74, 0.14],
  [0.62, 0.36],
  [0.5, 0.62],
  [0.42, 0.85],
  [0.34, 1.05],
  [0.24, 1.2],
  [0.14, 1.28],
  [0.0, 1.3],
];

/** Height of the lip of the bell under its beam, in world meters. */
export function bellMouthY(placement: BellPlacement): number {
  return placement.y - BELL_DROP * placement.scale;
}

/** Bell body in stone-blue, trim in pumpkin, hook and clapper in ink-night, the beam in night-navy. */
const BODY_TOKEN: PaletteToken = 'stone-blue';
const TRIM_TOKEN: PaletteToken = 'pumpkin';
const IRON_TOKEN: PaletteToken = 'ink-night';
const BEAM_TOKEN: PaletteToken = 'night-navy';

/** Moves a part of the bell from its own frame (lip at y 0) to the pivot's: hanging under the beam. */
const BODY_TOP = -BELL_HOOK;
const LIP_Y = BODY_TOP - BELL_BODY_HEIGHT;

function lathe(): BufferGeometry {
  const geometry = new LatheGeometry(BELL_PROFILE.map(([r, y]) => new Vector2(r, y)), 28);
  geometry.translate(0, LIP_Y, 0);
  return geometry;
}

function ring(radius: number, tube: number, y: number): BufferGeometry {
  const geometry = new TorusGeometry(radius, tube, 8, 28);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, LIP_Y + y, 0);
  return geometry;
}

/** The geometry of each palette token of the hanging bell (the pivot's children), at the bell's scale. */
export function bellGeometries(scale: number): ReadonlyMap<PaletteToken, BufferGeometry> {
  const hook = new BoxGeometry(0.1, 0.2, 0.1);
  hook.translate(0, -0.1, 0);
  const clapperRod = new CylinderGeometry(0.025, 0.025, 1.0, 8);
  clapperRod.translate(0, BODY_TOP - 0.5, 0);
  const clapper = new SphereGeometry(0.1, 12, 10);
  clapper.translate(0, LIP_Y + 0.02, 0);
  const crown = new TorusGeometry(0.1, 0.035, 8, 16);
  crown.translate(0, BODY_TOP + 0.04, 0);

  const parts = new Map<PaletteToken, BufferGeometry[]>([
    [BODY_TOKEN, [lathe()]],
    [TRIM_TOKEN, [ring(0.8, 0.05, 0.02), ring(0.63, 0.04, 0.36), crown]],
    [IRON_TOKEN, [hook, clapperRod, clapper]],
  ]);
  const out = new Map<PaletteToken, BufferGeometry>();
  for (const [token, list] of parts) {
    const merged = mergeGeometries(list);
    for (const g of list) g.dispose();
    merged.scale(scale, scale, scale);
    out.set(token, merged);
  }
  return out;
}

/** A built bell: the root to add to the level, the pivot the bell hangs from, and the beam. */
export interface BuiltBell {
  readonly root: Group;
  readonly pivot: Group;
  readonly beam: Mesh;
}

function toonMesh(name: string, geometry: BufferGeometry, token: PaletteToken): Mesh {
  const mesh = new Mesh(geometry, getToonMaterial(new MeshStandardMaterial({ color: paletteHex(token) })));
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The bell at `placement`: a night-navy beam on the root and the bell (3 meshes) on the pivot under it. */
export function buildBell(placement: BellPlacement): BuiltBell {
  const root = new Group();
  root.name = `bell:${placement.id}`;
  root.position.set(placement.x, placement.y, placement.z);
  root.rotation.y = placement.rotY;

  const beam = toonMesh(`${root.name}:beam`, new BoxGeometry(placement.beamLength, BEAM_SIZE, BEAM_SIZE), BEAM_TOKEN);
  root.add(beam);

  const pivot = new Group();
  pivot.name = `${root.name}:pivot`;
  for (const [token, geometry] of bellGeometries(placement.scale)) pivot.add(toonMesh(`${root.name}:${token}`, geometry, token));
  root.add(pivot);
  return { root, pivot, beam };
}
