// Mortimer's radio on a grave (game-design.md, Narrator; zone1-graveyard.jpg): an old table radio with a
// glowing dial and an antenna, built in code from a few boxes and cylinders (no model file). One mesh per
// palette token, so the whole radio costs five draw calls. Built once with its zone world.
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paletteHex, type PaletteToken } from '../render/palette';
import { getToonMaterial } from '../render/toonMaterials';

/** Where the radio stands: on top of a grave, `y` is the top of the grave slab. `rotY` turns its front (+Z) round. */
export interface RadioPlacement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  /** Uniform size factor, 1 by default. The Graveyard Gate radio is a little bigger than life, so it reads from the spawn. */
  readonly scale?: number;
}

/** One box or cylinder of the radio, in meters, in the radio's own frame (front toward +Z, base at y 0). */
export interface RadioPart {
  readonly shape: 'box' | 'cylinder';
  readonly token: PaletteToken;
  /** Center. */
  readonly pos: readonly [number, number, number];
  /** Box: width, height, depth. Cylinder: radius, height, radius. */
  readonly size: readonly [number, number, number];
  /** Tilt around Z, radians (the antenna). */
  readonly rotZ?: number;
  /** Turn a cylinder to point along Z (the dial and the knobs face the front). */
  readonly facesFront?: boolean;
  /** Emissive strength in `token` (0 or missing = none). Above about 1.5 it blooms. */
  readonly glow?: number;
}

/** Radio size: about 0.46 m wide, 0.28 m tall, 0.2 m deep, like a small table radio. */
export const RADIO_SIZE = { width: 0.46, height: 0.28, depth: 0.2 } as const;

/** Glow of the dial: bright enough to bloom, like a lantern flame. */
export const RADIO_DIAL_GLOW = 3;

/** The parts, from the body out. Colors are palette tokens only. */
export const RADIO_PARTS: readonly RadioPart[] = [
  // Body and a stone-blue front plate with the speaker slots.
  { shape: 'box', token: 'night-navy', pos: [0, 0.14, 0], size: [0.46, 0.28, 0.2] },
  { shape: 'box', token: 'stone-blue', pos: [-0.07, 0.14, 0.101], size: [0.22, 0.2, 0.01] },
  { shape: 'box', token: 'ink-night', pos: [-0.07, 0.19, 0.108], size: [0.18, 0.016, 0.01] },
  { shape: 'box', token: 'ink-night', pos: [-0.07, 0.14, 0.108], size: [0.18, 0.016, 0.01] },
  { shape: 'box', token: 'ink-night', pos: [-0.07, 0.09, 0.108], size: [0.18, 0.016, 0.01] },
  // The dial glows candle yellow, with a stone-blue ring round it.
  { shape: 'cylinder', token: 'stone-blue', pos: [0.13, 0.15, 0.104], size: [0.082, 0.012, 0.082], facesFront: true },
  { shape: 'cylinder', token: 'candle', pos: [0.13, 0.15, 0.11], size: [0.062, 0.012, 0.062], facesFront: true, glow: RADIO_DIAL_GLOW },
  // Two knobs under the dial.
  { shape: 'cylinder', token: 'pumpkin', pos: [0.09, 0.05, 0.108], size: [0.022, 0.02, 0.022], facesFront: true },
  { shape: 'cylinder', token: 'pumpkin', pos: [0.17, 0.05, 0.108], size: [0.022, 0.02, 0.022], facesFront: true },
  // The antenna leans back from the top left corner.
  { shape: 'cylinder', token: 'ink-night', pos: [-0.17, 0.5, -0.04], size: [0.006, 0.44, 0.006], rotZ: 0.26 },
  { shape: 'cylinder', token: 'stone-blue', pos: [-0.227, 0.725, -0.04], size: [0.014, 0.014, 0.014] },
];

function partGeometry(part: RadioPart): BufferGeometry {
  const [a, b, c] = part.size;
  const geometry: BufferGeometry =
    part.shape === 'box' ? new BoxGeometry(a, b, c) : new CylinderGeometry(a, c, b, 12);
  if (part.facesFront) geometry.rotateX(Math.PI / 2);
  if (part.rotZ) geometry.rotateZ(part.rotZ);
  geometry.translate(part.pos[0], part.pos[1], part.pos[2]);
  return geometry;
}

/**
 * The radio as a group of one merged mesh per palette token (and glow), placed at `placement`.
 * The meshes cast and receive shadows like the rest of the level.
 */
export function buildRadio(placement: RadioPlacement, parts: readonly RadioPart[] = RADIO_PARTS): Group {
  const group = new Group();
  group.name = 'mortimer-radio';
  const byLook = new Map<string, RadioPart[]>();
  for (const part of parts) {
    const key = `${part.token}|${part.glow ?? 0}`;
    const list = byLook.get(key);
    if (list) list.push(part);
    else byLook.set(key, [part]);
  }
  for (const [key, list] of byLook) {
    const first = list[0]!;
    const geometry = mergeGeometries(list.map(partGeometry));
    const source = new MeshStandardMaterial({
      color: paletteHex(first.token),
      ...(first.glow ? { emissive: paletteHex(first.token), emissiveIntensity: first.glow } : {}),
    });
    const mesh = new Mesh(geometry, getToonMaterial(source));
    mesh.name = `radio:${key}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.position.set(placement.x, placement.y, placement.z);
  group.rotation.y = placement.rotY;
  group.scale.setScalar(placement.scale ?? 1);
  return group;
}
