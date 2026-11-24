import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, type BufferGeometry, type Mesh, type Object3D } from 'three';
import { getKitEntry } from '../level/kitRegistry';
import { entryMatrix, type PlacedEntry } from '../level/layout';
import { lampPools, LAMP_KIT, type LampPool } from '../level/streetLamps';
import { toonify } from '../render/toonMaterials';

/** Seconds a zone's lamps take to light (requirement 26.11). */
export const LAMP_BLEND_SECONDS = 1;

/** Name of the per instance attribute that blends the glass glow (render/toonMaterials.ts, `HLK_LAMP`). */
export const LAMP_LIT_ATTRIBUTE = 'hlkLit';

function isMesh(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true;
}

/**
 * The street lamps of one zone (requirement 26): the `lamp_post` model, one instance per lamp, one instanced mesh
 * per mesh of the model. They start unlit: dark glass and no pool. `setLit(true)` blends the glass glow and the
 * ground pools (`pools`) to lit over `LAMP_BLEND_SECONDS`, and `update` moves that on. A lit lamp stays lit until
 * `setLit(false, true)` (a new run). Wall lanterns, window candles and jack o' lanterns are separate and always lit.
 */
export class StreetLamps {
  /** Every instanced mesh of the lamps. Add it to the zone's level root. */
  readonly object = new Group();
  /** One ground pool per lamp, in lamp order. `strength` follows the blend; `ZoneWorlds` pushes it to the shader. */
  readonly pools: LampPool[];
  readonly count: number;
  private readonly lit: Float32Array;
  private readonly attributes: InstancedBufferAttribute[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private level = 0;
  private target = 0;

  /**
   * `model` is an independent copy of the `lamp_post` scene (`AssetLoader.instantiate`): its materials are
   * replaced by the lamp variant of the toon material, so do not pass the cached scene itself.
   */
  constructor(model: Object3D, entries: readonly PlacedEntry[]) {
    this.count = entries.length;
    this.lit = new Float32Array(entries.length);
    this.pools = lampPools(entries);
    this.object.name = 'street-lamps';

    const { remap } = getKitEntry(LAMP_KIT);
    toonify(model, { ...(remap ? { remap } : {}), lamp: true, disposeOld: false });
    model.updateMatrixWorld(true);
    const toModel = new Matrix4().copy(model.matrixWorld).invert();
    const local = new Matrix4();
    const world = new Matrix4();
    const scratch = new Matrix4();

    model.traverse((object) => {
      if (!isMesh(object)) return;
      // The attribute lives on the geometry, so every zone's lamps get their own copy of it.
      const geometry = object.geometry.clone();
      const attribute = new InstancedBufferAttribute(this.lit, 1);
      geometry.setAttribute(LAMP_LIT_ATTRIBUTE, attribute);
      const mesh = new InstancedMesh(geometry, object.material, entries.length);
      mesh.name = `${LAMP_KIT}:${object.name || 'mesh'}`;
      local.multiplyMatrices(toModel, object.matrixWorld);
      entries.forEach((entry, index) => mesh.setMatrixAt(index, world.multiplyMatrices(entryMatrix(entry, scratch), local)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.object.add(mesh);
      this.attributes.push(attribute);
      this.geometries.push(geometry);
    });
  }

  /** How lit the lamps are now, 0 to 1. */
  get litLevel(): number {
    return this.level;
  }

  /** True when the lamps are lit or blending toward lit. */
  get isLit(): boolean {
    return this.target === 1;
  }

  /** Lights the lamps (over 1 s) or puts them out; `instant` skips the blend. Runs on events. */
  setLit(lit: boolean, instant = false): void {
    this.target = lit ? 1 : 0;
    if (instant) this.write(this.target);
  }

  /** Jumps to the target now: used when the zone comes into the scene. */
  snap(): void {
    this.write(this.target);
  }

  /** Moves the blend on by `realDt` seconds. Returns true when the lamps changed this call. Allocation free. */
  update(realDt: number): boolean {
    if (this.level === this.target || !(realDt > 0)) return false;
    const move = realDt / LAMP_BLEND_SECONDS;
    const next = this.target > this.level ? Math.min(this.target, this.level + move) : Math.max(this.target, this.level - move);
    this.write(next);
    return true;
  }

  private write(level: number): void {
    if (level === this.level) return;
    this.level = level;
    this.lit.fill(level);
    for (let i = 0; i < this.attributes.length; i++) this.attributes[i]!.needsUpdate = true;
    for (let i = 0; i < this.pools.length; i++) this.pools[i]!.strength = level;
  }

  /** Frees the cloned geometries (the shared toon materials stay). */
  dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) this.geometries[i]!.dispose();
  }
}
