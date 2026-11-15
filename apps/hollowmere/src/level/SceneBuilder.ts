import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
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
import { BRACKET_TOKEN, WALL_LANTERN_FLAME_Y, WALL_LANTERN_LIGHT, wallBrackets } from './wallLanterns';
import { WINDOW_GLOW, createWindowGlowTexture, windowCandles, windowPaneMatrices, type SillCandle } from './windows';

/**
 * Where the flame sits inside each light model (model space, scale 1). A light pool
 * is centered there. Kits without an entry give no light.
 */
export const LIGHT_ANCHORS: Partial<Readonly<Record<KitKey, Vec3>>> = {
  lamp_post: [0, 2.45, 1.1],
  lantern: [0, 0.5, 0],
  // Inside the glass, so the point light, the pool and the embers start at the flame.
  lantern_bracket: [0, WALL_LANTERN_FLAME_Y, 0],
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

/** Glow of a sill candle's flame, in `candle`: blooms like a lantern flame. */
export const CANDLE_FLAME_GLOW = 3;
/** Glow of a sill candle's wax, in `candle`: lit from its own flame, under the bloom threshold. */
export const CANDLE_WAX_GLOW = 0.2;

/**
 * Window panes (windows.ts): candlelit ones are dark glass with banded `candle` and
 * `pumpkin` glow rising from the sill candle, the rest are dark glass in `ink-night`,
 * so the sky never shows through the facade's openings. Lit panes come in two meshes,
 * one per side the candle stands on, so the glow always rises from it. One instanced
 * mesh each (empty sets are skipped).
 */
export function buildWindowPanes(entries: readonly PlacedEntry[]): InstancedMesh[] {
  // Faces +X after the turn, so the facade's outer side sees it. u runs across the
  // opening, v up from the sill, as windowGlowAt expects.
  const geometry = new PlaneGeometry(1, 1).rotateY(Math.PI / 2);
  const litPane = (glowSide: -1 | 1) => ({
    name: `window-glow:${glowSide > 0 ? 'right' : 'left'}`,
    lit: true,
    glowSide,
    source: new MeshStandardMaterial({
      color: paletteHex('ink-night'),
      emissive: paletteHex('candle'),
      emissiveIntensity: WINDOW_GLOW,
      emissiveMap: createWindowGlowTexture(glowSide),
    }),
  });
  const variants = [
    litPane(-1),
    litPane(1),
    { name: 'window-dark', lit: false, glowSide: undefined, source: new MeshStandardMaterial({ color: paletteHex('ink-night') }) },
  ];
  const meshes: InstancedMesh[] = [];
  for (const { name, lit, glowSide, source } of variants) {
    const matrices = windowPaneMatrices(entries, lit, glowSide);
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
 * Sill candles of the lit windows (windows.ts): one instanced mesh for the wax (mist,
 * warmed a little by its flame) and one for the flames (emissive `candle`, blooms).
 * No point lights and no pools, so the walls get no warm wash. Too small to matter
 * in the moon shadow map, and they stay lit by their own flame, so no shadows.
 * Empty when no window is lit.
 */
export function buildWindowCandles(entries: readonly PlacedEntry[]): InstancedMesh[] {
  const candles = windowCandles(entries);
  if (candles.length === 0) return [];
  const parts = [
    {
      name: 'window-candle:wax',
      geometry: new CylinderGeometry(1, 1, 1, 8),
      // Wax is mist, not bone: bone is for characters and UI (art-style.md), and the
      // KayKit candles' wax is remapped to mist too (atlasRemap.ts `candle`).
      source: new MeshStandardMaterial({ color: paletteHex('mist'), emissive: paletteHex('candle'), emissiveIntensity: CANDLE_WAX_GLOW }),
      matrix: (candle: SillCandle) => candle.wax,
    },
    {
      name: 'window-candle:flame',
      geometry: new SphereGeometry(0.5, 6, 4),
      source: new MeshStandardMaterial({ color: paletteHex('candle'), emissive: paletteHex('candle'), emissiveIntensity: CANDLE_FLAME_GLOW }),
      matrix: (candle: SillCandle) => candle.flame,
    },
  ];
  return parts.map(({ name, geometry, source, matrix }) => {
    const mesh = new InstancedMesh(geometry, getToonMaterial(source), candles.length);
    mesh.name = name;
    candles.forEach((candle, index) => mesh.setMatrixAt(index, matrix(candle)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  });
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
 * Iron wall brackets of the wall lanterns (wallLanterns.ts): every plate, arm, brace
 * and knob in one instanced unit box mesh, in `BRACKET_TOKEN`. Empty when the layout
 * has no wall lantern.
 */
export function buildWallBrackets(entries: readonly PlacedEntry[]): InstancedMesh[] {
  const parts = wallBrackets(entries);
  if (parts.length === 0) return [];
  const material = getToonMaterial(new MeshStandardMaterial({ color: paletteHex(BRACKET_TOKEN) }));
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, parts.length);
  mesh.name = 'wall-bracket';
  parts.forEach((part, index) => mesh.setMatrixAt(index, part.matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return [mesh];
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
  /** World positions of the point lights of every light entry, in layout order (`pointLightPositions`). */
  readonly pointLights: readonly Vector3[];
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

/**
 * Where a light entry's point light sits from its flame, in meters: `out` level along
 * the entry's model +X (away from the wall), `down` lower. Kits without an entry
 * light from the flame.
 */
export const POINT_LIGHT_OFFSETS: Partial<Readonly<Record<KitKey, { readonly out: number; readonly down: number }>>> = {
  lantern_bracket: WALL_LANTERN_LIGHT,
};

/**
 * World positions of every light entry's point light (render/lanternLights.ts), in
 * the same order as `lightAnchors`: the flame, moved out from the wall for wall
 * lanterns (`POINT_LIGHT_OFFSETS`).
 */
export function pointLightPositions(entries: readonly PlacedEntry[]): Vector3[] {
  const anchors = lightAnchors(entries);
  let i = 0;
  for (const entry of entries) {
    if (!LIGHT_ANCHORS[entry.kit]) continue;
    const offset = POINT_LIGHT_OFFSETS[entry.kit];
    if (offset) {
      anchors[i]!.x += Math.cos(entry.rotY) * offset.out;
      anchors[i]!.y -= offset.down;
      anchors[i]!.z -= Math.sin(entry.rotY) * offset.out;
    }
    i += 1;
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
  for (const mesh of [
    ...buildWindowPanes(entries),
    ...buildWindowCandles(entries),
    ...buildFacadeDetails(entries),
    ...buildWallBrackets(entries),
    ...stones,
  ]) {
    root.add(mesh);
    meshCount += 1;
  }
  return {
    root,
    bounds: layoutBounds(entries),
    lightAnchors: lightAnchors(entries),
    pointLights: pointLightPositions(entries),
    glowPools: glowPools(entries),
    meshCount,
  };
}
