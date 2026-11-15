import {
  Box3,
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
  type Mesh,
  type Object3D,
} from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { GlowPool } from '../render/lightPools';
import { paletteHex } from '../render/palette';
import { getToonMaterial, toonify } from '../render/toonMaterials';
import {
  GAP_FLOOR_TOKEN,
  STONE_FACE_TOKENS,
  STONE_FACES,
  gapFloorMatrix,
  nominalStoneSize,
  stoneBlockGeometry,
  stoneMatrix,
  streetStones,
  type CobbleStreet,
} from './cobbles';
import { FACADE_DETAIL_TOKENS, LIGHT_POOL_FACADE_DETAILS, facadeDetails, type FacadeDetailKind } from './facadeDetails';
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

/**
 * Low glowing props that throw a small ground pool (render/lightPools.ts `GlowPool`)
 * but get no point light and no embers: jack o' lanterns. Radius in meters at scale
 * 1 (it scales with the entry); strength is a share of a lantern pool.
 */
export const GLOW_POOLS: Partial<Readonly<Record<KitKey, { readonly radius: number; readonly strength: number }>>> = {
  pumpkin_jack: { radius: 3, strength: 0.75 },
};

/** A glow pool centered under the footprint of every glowing prop entry. */
export function glowPools(entries: readonly PlacedEntry[]): GlowPool[] {
  const pools: GlowPool[] = [];
  for (const entry of entries) {
    const glow = GLOW_POOLS[entry.kit];
    if (!glow) continue;
    const { min, max } = KIT_BOUNDS[entry.kit];
    _corner.set((min[0] + max[0]) / 2, 0, (min[2] + max[2]) / 2).applyMatrix4(entryMatrix(entry, _matrix));
    pools.push({ x: _corner.x, z: _corner.z, radius: glow.radius * entry.scale, strength: glow.strength });
  }
  return pools;
}

/**
 * Window openings that can hold a candlelit pane (model space, scale 1). The pane
 * sits just behind the facade (+X is the street side) and a little larger than the
 * opening, so the frame overlaps its edges.
 */
export interface WindowOpening {
  readonly center: Vec3;
  readonly halfY: number;
  readonly halfZ: number;
  /** -1 if the module's street side is its -X face (the layout turns it around), so the pane faces -X. */
  readonly facing?: 1 | -1;
}

export const WINDOW_OPENINGS: Partial<Readonly<Record<KitKey, WindowOpening>>> = {
  wall_wood_shutters: { center: [0.435, 0.5, 0], halfY: 0.21, halfZ: 0.16 },
  // This module closes its opening with a back panel at x 0.475, so the pane sits just in front of it.
  wall_wood_window: { center: [0.485, 0.5, 0], halfY: 0.21, halfZ: 0.09 },
  // Paned window: the pane sits behind the window bars (x 0.44 to 0.46), inside the reveal.
  wall_timber_window: { center: [0.43, 0.5, 0], halfY: 0.305, halfZ: 0.205 },
  // Shutters and glass are on the module's -X face: just in front of the glass (x 0.39).
  // Window bars in front of it come from facadeDetails.ts.
  wall_timber_shutters: { center: [0.386, 0.5, 0], halfY: 0.2, halfZ: 0.23, facing: -1 },
};

/** Share of windows with a candle behind them. The rest stay dark. */
export const LIT_WINDOW_SHARE = 0.45;
/** Emissive strength of a lit pane in `candle`: glows, with a soft bloom. */
export const WINDOW_GLOW = 1.6;

/** Deterministic 0..1 hash of a position, so the same windows are lit on every load. */
function positionHash(pos: Vec3): number {
  const s = Math.sin(pos[0] * 12.9898 + pos[1] * 78.233 + pos[2] * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** True for the window entries that get a candlelit pane. */
export function isWindowLit(entry: PlacedEntry): boolean {
  return WINDOW_OPENINGS[entry.kit] !== undefined && positionHash(entry.pos) < LIT_WINDOW_SHARE;
}

/** World matrices of the lit (or the dark) panes: a unit plane facing +X, scaled to the opening. */
export function windowPaneMatrices(entries: readonly PlacedEntry[], lit: boolean): Matrix4[] {
  const out: Matrix4[] = [];
  const local = new Matrix4();
  const turn = new Matrix4().makeRotationY(Math.PI);
  for (const entry of entries) {
    const opening = WINDOW_OPENINGS[entry.kit];
    if (!opening || isWindowLit(entry) !== lit) continue;
    local.makeScale(1, opening.halfY * 2, opening.halfZ * 2);
    if (opening.facing === -1) local.premultiply(turn);
    local.setPosition(...opening.center);
    out.push(new Matrix4().multiplyMatrices(entryMatrix(entry, _matrix), local));
  }
  return out;
}

/**
 * Window panes: candlelit ones glow in `candle`, the rest are dark glass in
 * `ink-night`, so the sky never shows through the facade's openings. One
 * instanced mesh each (empty sets are skipped).
 */
export function buildWindowPanes(entries: readonly PlacedEntry[]): InstancedMesh[] {
  // Faces +X after the turn, so the facade's outer side sees it.
  const geometry = new PlaneGeometry(1, 1).rotateY(Math.PI / 2);
  const variants = [
    {
      name: 'window-glow',
      lit: true,
      source: new MeshStandardMaterial({ color: paletteHex('ink-night'), emissive: paletteHex('candle'), emissiveIntensity: WINDOW_GLOW }),
    },
    { name: 'window-dark', lit: false, source: new MeshStandardMaterial({ color: paletteHex('ink-night') }) },
  ];
  const meshes: InstancedMesh[] = [];
  for (const { name, lit, source } of variants) {
    const matrices = windowPaneMatrices(entries, lit);
    if (matrices.length === 0) continue;
    const mesh = new InstancedMesh(geometry, getToonMaterial(source), matrices.length);
    mesh.name = name;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.castShadow = false;
    mesh.receiveShadow = !lit;
    meshes.push(mesh);
  }
  return meshes;
}

/**
 * Facade details (facadeDetails.ts): door planks, doorsteps and wall stones, one
 * instanced unit box mesh per kind, each in its palette token. Empty kinds are skipped.
 */
export function buildFacadeDetails(entries: readonly PlacedEntry[]): InstancedMesh[] {
  const geometry = new BoxGeometry(1, 1, 1);
  const byKind = new Map<FacadeDetailKind, Matrix4[]>();
  for (const { kind, matrix } of facadeDetails(entries)) {
    const list = byKind.get(kind);
    if (list) list.push(matrix);
    else byKind.set(kind, [matrix]);
  }
  const meshes: InstancedMesh[] = [];
  for (const [kind, matrices] of byKind) {
    const source = new MeshStandardMaterial({ color: paletteHex(FACADE_DETAIL_TOKENS[kind]) });
    const material = getToonMaterial(source, null, { lightPools: LIGHT_POOL_FACADE_DETAILS.includes(kind) });
    const mesh = new InstancedMesh(geometry, material, matrices.length);
    mesh.name = `facade:${kind}`;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    // Flat details on the wall add nothing to the moon shadow; steps do.
    mesh.castShadow = kind === 'doorstep';
    mesh.receiveShadow = true;
    meshes.push(mesh);
  }
  return meshes;
}

/**
 * Cobblestones, curb stones and the dark gap floor under them (cobbles.ts): one
 * instanced mesh per stone kind with a material per face group, plus the gap floor.
 * All are ground materials lit by the lantern pools. Flat on the ground, so they
 * only receive shadows.
 */
export function buildStreetStones(street: CobbleStreet): InstancedMesh[] {
  const stones = streetStones(street);
  const meshes: InstancedMesh[] = [];
  const matrix = new Matrix4();
  for (const kind of ['cobble', 'curb'] as const) {
    const ofKind = stones.filter((stone) => stone.kind === kind);
    if (ofKind.length === 0) continue;
    const faceMaterials = STONE_FACES.map((face) =>
      getToonMaterial(new MeshStandardMaterial({ color: paletteHex(STONE_FACE_TOKENS[kind][face]) }), null, { lightPools: true }),
    );
    const nominal = nominalStoneSize(kind, street);
    const mesh = new InstancedMesh(stoneBlockGeometry(nominal), faceMaterials, ofKind.length);
    mesh.name = `street:${kind}`;
    ofKind.forEach((stone, index) => mesh.setMatrixAt(index, stoneMatrix(stone, nominal, matrix)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    meshes.push(mesh);
  }
  const floorMaterial = getToonMaterial(new MeshStandardMaterial({ color: paletteHex(GAP_FLOOR_TOKEN) }), null, { lightPools: true });
  const floor = new InstancedMesh(new BoxGeometry(1, 1, 1), floorMaterial, 1);
  floor.name = 'street:gap-floor';
  floor.setMatrixAt(0, gapFloorMatrix(street, matrix));
  floor.instanceMatrix.needsUpdate = true;
  floor.computeBoundingBox();
  floor.computeBoundingSphere();
  floor.castShadow = false;
  floor.receiveShadow = true;
  meshes.push(floor);
  return meshes;
}

export interface BuildLevelOptions {
  /** Cobbled road to build in code (cobbles.ts). Default none. */
  readonly cobbles?: CobbleStreet;
}

export interface BuiltLevel {
  /** Every instanced mesh of the layout. */
  readonly root: Group;
  /** World space box around every entry: casters and receivers for the shadow map. */
  readonly bounds: Box3;
  /** World positions of the flames of every light entry, in layout order. */
  readonly lightAnchors: readonly Vector3[];
  /** Small ground pools of the glowing props (jack o' lanterns), in layout order. */
  readonly glowPools: readonly GlowPool[];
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
  const { category, remap, meshRemap, lightPools } = getKitEntry(kit);
  toonify(model, { ...(remap ? { remap } : {}), ...(meshRemap ? { meshRemap } : {}), lightPools: lightPools ?? false });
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
export async function buildLevel(
  entries: readonly PlacedEntry[],
  assets: AssetLoader,
  options: BuildLevelOptions = {},
): Promise<BuiltLevel> {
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
  const stones = options.cobbles ? buildStreetStones(options.cobbles) : [];
  for (const mesh of [...buildWindowPanes(entries), ...buildFacadeDetails(entries), ...stones]) {
    root.add(mesh);
    meshCount += 1;
  }
  return { root, bounds: layoutBounds(entries), lightAnchors: lightAnchors(entries), glowPools: glowPools(entries), meshCount };
}
