// Crypt door slabs (game-design.md, Hollowmere level; zone3-crypt.jpg): a stone frame with a heavy night-navy
// slab in it, built in code from boxes and cylinders (no model file). The frame and the slab are two groups,
// one merged mesh per palette token each, so a station can lift or slide the slab alone when its door opens.
// Built once with the Crypt world.
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paletteHex, type PaletteToken } from '../render/palette';
import { getToonMaterial } from '../render/toonMaterials';

/** The doors of the Crypt: the order door, the match door and the exit to the Bell Tower. */
export type DoorId = 'orderDoor' | 'matchDoor' | 'exit';

/**
 * Where a door stands. `z` is the wall face the door sits on, `x` the center of the opening, `rotY` turns the
 * front (+Z at 0) round. The slab fills an opening of `width` by `height` meters, and the frame reaches 0.5 m out
 * from the wall.
 */
export interface DoorPlacement {
  readonly id: DoorId;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly width: number;
  readonly height: number;
}

/** One box or cylinder of a door, in the door's own frame (front toward +Z, wall face at z 0, floor at y 0). */
export interface DoorPart {
  readonly shape: 'box' | 'cylinder';
  readonly token: PaletteToken;
  /** Center. */
  readonly pos: readonly [number, number, number];
  /** Box: width, height, depth. Cylinder: radius, height, radius. */
  readonly size: readonly [number, number, number];
  /** Turn a cylinder to point along Z (the rune plate faces the front). */
  readonly facesFront?: boolean;
}

/** Slab thickness and how far the frame stands out from the wall, in meters. */
export const DOOR_SLAB_DEPTH = 0.22;
export const DOOR_FRAME_DEPTH = 0.5;
/** Frame jamb width and lintel height, in meters. */
const JAMB = 0.4;
const LINTEL = 0.4;

/** The stone frame: two jambs, a lintel and a rune plate on the lintel. Stone-blue and dusk-teal. */
export function doorFrameParts(width: number, height: number): readonly DoorPart[] {
  const jambX = width / 2 + JAMB / 2;
  const top = height + LINTEL;
  return [
    { shape: 'box', token: 'stone-blue', pos: [-jambX, top / 2, DOOR_FRAME_DEPTH / 2], size: [JAMB, top, DOOR_FRAME_DEPTH] },
    { shape: 'box', token: 'stone-blue', pos: [jambX, top / 2, DOOR_FRAME_DEPTH / 2], size: [JAMB, top, DOOR_FRAME_DEPTH] },
    {
      shape: 'box',
      token: 'stone-blue',
      pos: [0, height + LINTEL / 2, DOOR_FRAME_DEPTH / 2],
      size: [width + JAMB * 2, LINTEL, DOOR_FRAME_DEPTH],
    },
    // A threshold step in front of the slab.
    { shape: 'box', token: 'stone-blue', pos: [0, 0.04, DOOR_FRAME_DEPTH / 2 + 0.05], size: [width, 0.08, DOOR_FRAME_DEPTH + 0.1] },
    // The rune plate over the door.
    {
      shape: 'cylinder',
      token: 'dusk-teal',
      pos: [0, height + LINTEL / 2, DOOR_FRAME_DEPTH + 0.01],
      size: [0.15, 0.03, 0.15],
      facesFront: true,
    },
  ];
}

/** The slab: a night-navy block with three ink-night iron bands, stone-blue studs and a dusk-teal rune plate. */
export function doorSlabParts(width: number, height: number): readonly DoorPart[] {
  const z = DOOR_SLAB_DEPTH / 2 + 0.04;
  const front = z + DOOR_SLAB_DEPTH / 2;
  const parts: DoorPart[] = [{ shape: 'box', token: 'night-navy', pos: [0, height / 2, z], size: [width, height, DOOR_SLAB_DEPTH] }];
  for (const at of [0.2, 0.5, 0.8]) {
    parts.push({ shape: 'box', token: 'ink-night', pos: [0, height * at, front + 0.015], size: [width + 0.02, 0.12, 0.04] });
  }
  for (const side of [-1, 1]) {
    for (const at of [0.2, 0.8]) {
      parts.push({ shape: 'box', token: 'stone-blue', pos: [side * (width / 2 - 0.2), height * at, front + 0.05], size: [0.12, 0.12, 0.06] });
    }
  }
  parts.push({
    shape: 'cylinder',
    token: 'dusk-teal',
    pos: [0, height * 0.5, front + 0.04],
    size: [0.3, 0.05, 0.3],
    facesFront: true,
  });
  return parts;
}

function partGeometry(part: DoorPart): BufferGeometry {
  const [a, b, c] = part.size;
  const geometry: BufferGeometry = part.shape === 'box' ? new BoxGeometry(a, b, c) : new CylinderGeometry(a, c, b, 14);
  if (part.facesFront) geometry.rotateX(Math.PI / 2);
  geometry.translate(part.pos[0], part.pos[1], part.pos[2]);
  return geometry;
}

/** One merged mesh per palette token, all on the shared toon material. */
function buildParts(name: string, parts: readonly DoorPart[]): Group {
  const group = new Group();
  group.name = name;
  const byToken = new Map<PaletteToken, DoorPart[]>();
  for (const part of parts) {
    const list = byToken.get(part.token);
    if (list) list.push(part);
    else byToken.set(part.token, [part]);
  }
  for (const [token, list] of byToken) {
    const geometries = list.map(partGeometry);
    const geometry = mergeGeometries(geometries);
    for (const g of geometries) g.dispose();
    const mesh = new Mesh(geometry, getToonMaterial(new MeshStandardMaterial({ color: paletteHex(token) })));
    mesh.name = `${name}:${token}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** A built door: the root to add to the level, and the slab group a station moves when the door opens. */
export interface BuiltDoor {
  readonly root: Group;
  readonly frame: Group;
  readonly slab: Group;
}

/** The door at `placement`: a `frame` group and a `slab` group under one root (4 meshes, one per palette token). */
export function buildDoorSlab(placement: DoorPlacement): BuiltDoor {
  const root = new Group();
  root.name = `crypt-door:${placement.id}`;
  const frame = buildParts(`${root.name}:frame`, doorFrameParts(placement.width, placement.height));
  const slab = buildParts(`${root.name}:slab`, doorSlabParts(placement.width, placement.height));
  root.add(frame, slab);
  root.position.set(placement.x, 0, placement.z);
  root.rotation.y = placement.rotY;
  return { root, frame, slab };
}
