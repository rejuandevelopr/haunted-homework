import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { KIT_BOUNDS, type KitBounds } from './kitBounds';
import { getKitEntry, type KitCategory, type KitKey } from './kitRegistry';
import { solidFacadeBoxes } from './facadeDetails';
import { entryMatrix, type PlacedEntry } from './layout';

/**
 * Static colliders (design.md, Collision): one box per solid layout entry, merged
 * into one geometry with one BVH. Boxes come from the measured kit bounds, turned,
 * tilted and scaled like the model, so leaning walls get leaning boxes.
 *
 * Boxes, not the render meshes: the player only needs solid walls and props, and a
 * box per entry keeps the BVH to a few thousand triangles.
 */

/** Kinds of kits that never block the player: the floor is handled by ground height. */
const NON_SOLID: readonly KitCategory[] = ['ground', 'character', 'animation'];

/** Entries whose box starts above this height (meters) cannot touch a standing player. */
export const MAX_COLLIDER_BOTTOM = 2;

/**
 * Collider box overrides in model space, for kits whose full bounds would block
 * more than the model fills. The lamp post bounds include the arm that reaches
 * over the street at head height: only the pole is solid.
 */
export const COLLIDER_BOUNDS: Partial<Readonly<Record<KitKey, KitBounds>>> = {
  lamp_post: { min: [-0.25, 0, -0.216], max: [0.25, 3.3, 0.216] },
};

/**
 * Round props collide as an unturned box: their shape barely changes with the turn,
 * and an unturned box never forms a sharp wedge with the street bounds or the walls,
 * where the capsule could get pinched a little way into it (a jack o' lantern turned
 * toward the spawn, right against the facade). Their pivots are centered.
 */
export const ROUND_KITS: readonly KitKey[] = ['pumpkin', 'pumpkin_jack', 'pumpkin_small'];

/** Corner `i` takes max on x if bit 0 is set, on y if bit 1, on z if bit 2. Two triangles per face. */
const BOX_TRIANGLES: readonly number[] = [
  0, 2, 6, 0, 6, 4, // -x
  1, 5, 7, 1, 7, 3, // +x
  0, 4, 5, 0, 5, 1, // -y
  2, 3, 7, 2, 7, 6, // +y
  0, 1, 3, 0, 3, 2, // -z
  4, 6, 7, 4, 7, 5, // +z
];

/** True if the kit blocks the player. */
export function isSolidKit(kit: KitKey): boolean {
  return !NON_SOLID.includes(getKitEntry(kit).category);
}

const _matrix = new Matrix4();
const _corner = new Vector3();

/**
 * Merged collider geometry (positions plus index, world space) for every solid
 * entry whose box reaches below head height, plus the solid facade details
 * (doorsteps, facadeDetails.ts).
 */
export function buildColliderGeometry(entries: readonly PlacedEntry[]): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  let corners = 0;

  for (const entry of entries) {
    if (!isSolidKit(entry.kit)) continue;
    const { min, max } = COLLIDER_BOUNDS[entry.kit] ?? KIT_BOUNDS[entry.kit];
    entryMatrix(ROUND_KITS.includes(entry.kit) ? { ...entry, rotY: 0, rotZ: 0 } : entry, _matrix);
    const start = positions.length;
    let bottom = Infinity;
    for (let i = 0; i < 8; i += 1) {
      _corner.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]).applyMatrix4(_matrix);
      positions.push(_corner.x, _corner.y, _corner.z);
      bottom = Math.min(bottom, _corner.y);
    }
    if (bottom > MAX_COLLIDER_BOTTOM) {
      positions.length = start;
      continue;
    }
    for (const corner of BOX_TRIANGLES) index.push(corners + corner);
    corners += 8;
  }

  // Solid facade details (doorsteps): unit boxes placed by their matrices.
  for (const matrix of solidFacadeBoxes(entries)) {
    for (let i = 0; i < 8; i += 1) {
      _corner.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5).applyMatrix4(matrix);
      positions.push(_corner.x, _corner.y, _corner.z);
    }
    for (const corner of BOX_TRIANGLES) index.push(corners + corner);
    corners += 8;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  return geometry;
}

export interface LevelColliders {
  readonly bvh: MeshBVH;
  readonly geometry: BufferGeometry;
  /** Number of collider boxes in the BVH. */
  readonly boxCount: number;
}

/** One BVH over every solid entry of the layout. Build it once per level. */
export function buildColliders(entries: readonly PlacedEntry[]): LevelColliders {
  const geometry = buildColliderGeometry(entries);
  const bvh = new MeshBVH(geometry);
  return { bvh, geometry, boxCount: (geometry.index?.count ?? 0) / BOX_TRIANGLES.length };
}
