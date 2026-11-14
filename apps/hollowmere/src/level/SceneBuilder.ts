import { Box3, Group, InstancedMesh, Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { toonify } from '../render/toonMaterials';
import { KIT_BOUNDS } from './kitBounds';
import { getKitEntry, type KitKey } from './kitRegistry';
import { entryMatrix, groupByKit, type PlacedEntry, type Vec3 } from './layout';

/**
 * Where the flame sits inside each light model (model space, scale 1). A light pool
 * is centered there. Kits without an entry give no light.
 */
export const LIGHT_ANCHORS: Partial<Readonly<Record<KitKey, Vec3>>> = {
  lamp_post: [0, 2.45, 1.1],
  lantern: [0, 0.5, 0],
  lantern_hanging: [0, -0.75, 0],
  lantern_wall: [0, 1.35, 0],
  candle_cluster: [0, 0.7, 0],
};

export interface BuiltLevel {
  /** Every instanced mesh of the layout. */
  readonly root: Group;
  /** World space box around every entry: casters and receivers for the shadow map. */
  readonly bounds: Box3;
  /** World positions of the flames of every light entry, in layout order. */
  readonly lightAnchors: readonly Vector3[];
  /** Number of instanced meshes, one draw call each per scene pass. */
  readonly meshCount: number;
}

const _corner = new Vector3();
const _matrix = new Matrix4();

/** World box around every entry, from the measured kit bounds. */
export function layoutBounds(entries: readonly PlacedEntry[], target: Box3 = new Box3()): Box3 {
  target.makeEmpty();
  for (const entry of entries) {
    const { min, max } = KIT_BOUNDS[entry.kit];
    entryMatrix(entry, _matrix);
    for (let i = 0; i < 8; i += 1) {
      target.expandByPoint(
        _corner.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]).applyMatrix4(_matrix),
      );
    }
  }
  return target;
}

/** World positions of every light entry's flame. */
export function lightAnchors(entries: readonly PlacedEntry[]): Vector3[] {
  const anchors: Vector3[] = [];
  for (const entry of entries) {
    const offset = LIGHT_ANCHORS[entry.kit];
    if (!offset) continue;
    anchors.push(new Vector3(offset[0], offset[1], offset[2]).applyMatrix4(entryMatrix(entry, _matrix)));
  }
  return anchors;
}

function isMesh(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true;
}

/**
 * Builds one instanced mesh per mesh of each kit model, with one instance per
 * layout entry. Every kit therefore costs a fixed number of draw calls, however
 * often the layout repeats it. Materials are converted to the shared toon material.
 */
export function instanceKit(kit: KitKey, model: Object3D, entries: readonly PlacedEntry[]): InstancedMesh[] {
  const { category } = getKitEntry(kit);
  toonify(model);
  model.updateMatrixWorld(true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const meshes: InstancedMesh[] = [];
  const local = new Matrix4();
  const world = new Matrix4();

  model.traverse((object) => {
    if (!isMesh(object)) return;
    if ((object as { isSkinnedMesh?: boolean }).isSkinnedMesh) {
      throw new Error(`Kit "${kit}" has skinned meshes and cannot be instanced as scenery.`);
    }
    local.multiplyMatrices(toModel, object.matrixWorld);
    const instanced = new InstancedMesh(object.geometry, object.material, entries.length);
    instanced.name = `${kit}:${object.name || 'mesh'}`;
    entries.forEach((entry, index) => {
      instanced.setMatrixAt(index, world.multiplyMatrices(entryMatrix(entry, _matrix), local));
    });
    instanced.instanceMatrix.needsUpdate = true;
    instanced.computeBoundingBox();
    instanced.computeBoundingSphere();
    // The ground only receives: it is flat, so its shadow would land on nothing.
    instanced.castShadow = category !== 'ground';
    instanced.receiveShadow = true;
    meshes.push(instanced);
  });
  return meshes;
}

/** Loads every kit the layout uses (in parallel) and builds the instanced scene. */
export async function buildLevel(entries: readonly PlacedEntry[], assets: AssetLoader): Promise<BuiltLevel> {
  const groups = [...groupByKit(entries)];
  const models = await Promise.all(groups.map(([kit]) => assets.load(kit)));
  const root = new Group();
  root.name = 'level';
  let meshCount = 0;
  groups.forEach(([kit, group], index) => {
    for (const mesh of instanceKit(kit, models[index]!.scene, group)) {
      root.add(mesh);
      meshCount += 1;
    }
  });
  return { root, bounds: layoutBounds(entries), lightAnchors: lightAnchors(entries), meshCount };
}
