// The built zone worlds (design 6.1). Each world is built once, cached and kept, so a zone transition,
// "Restart level" and "Play again" reuse it. One world is in the scene at a time: `activate` swaps the
// level root, the embers and the lantern lights, then points the player, the light pools, the shadow
// area and the time of day at the new world.
import type { Box3, Object3D, Vector3 } from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { CryptDoors } from '../entities/CryptDoors';
import type { PlayerOptions } from '../entities/PlayerController';
import { StreetLamps } from '../entities/StreetLamps';
import { buildBell, type BuiltBell } from '../level/bells';
import { buildColliders, type LevelColliders } from '../level/colliders';
import { buildDoorSlab, type BuiltDoor, type DoorId } from '../level/doorSlabs';
import { parseLayout } from '../level/layout';
import { buildRadio } from '../level/radioProp';
import { buildLevel, type BuiltLevel } from '../level/SceneBuilder';
import { LAMP_KIT, lampEntries } from '../level/streetLamps';
import { ZONE_WORLDS, type ZoneWorldDef } from '../level/zoneWorlds';
import { Embers } from '../render/Embers';
import { LanternLights } from '../render/lanternLights';
import { DEFAULT_LIGHT_POOLS, setLightPools, setPoolStrength, type GlowPool } from '../render/lightPools';
import { ZONES, type ZoneId } from '../rules/zones';

/** One built zone: everything `activate` puts into the scene, plus what the player collides with. */
export interface BuiltZoneWorld {
  readonly def: ZoneWorldDef;
  readonly level: BuiltLevel;
  readonly colliders: LevelColliders;
  readonly lanternLights: LanternLights;
  readonly embers: Embers;
  /** The code made door slabs by id (the Crypt's order door, match door and exit). Empty in other zones. */
  readonly doors: Readonly<Partial<Record<DoorId, BuiltDoor>>>;
  /** The Crypt's openings (slabs that sink, the altar glow), or null in a zone without doors. */
  readonly cryptDoors: CryptDoors | null;
  /** The code made bells of the Bell Tower (each a beam and a pivot the bell hangs from). Empty in other zones. */
  readonly bells: readonly BuiltBell[];
  /** The zone's street lamps (`def.streetLamps`), or null when it has none. Their meshes are in `level.root`. */
  readonly lamps: StreetLamps | null;
  /**
   * The ground pools of the zone that are not wall lanterns: the lamps' pools first (so they win if the shader's
   * pool limit is reached), then the glow pools of the jack o' lanterns. Handed to `setLightPools`.
   */
  readonly pools: readonly GlowPool[];
}

/**
 * What `activate` touches. Structural, so tests pass plain objects.
 * `player` is the `PlayerController` (its `setWorld` arrives in task 14.2), `timeOfDay` the `TimeOfDay`
 * (its `refresh` too).
 */
export interface ZoneStage {
  /** The scene that holds the level root and the lantern lights. */
  readonly scene: Pick<Object3D, 'add' | 'remove'>;
  /** The overlay scene that holds the embers (no ink lines on particles). */
  readonly overlay: Pick<Object3D, 'add' | 'remove'>;
  /** The shadow map area, set to the world's bounds. */
  readonly shadowArea: Box3;
  /** The camera position, where the lantern lights are placed first. */
  readonly viewer: Vector3;
  readonly player: {
    setWorld(options: PlayerOptions): void;
    teleport(x: number, z: number, yaw?: number, pitch?: number): void;
  };
  readonly timeOfDay: { refresh(): void };
}

export interface ZoneWorldsOptions {
  /** Definitions to build from. Default `ZONE_WORLDS`. */
  readonly defs?: Readonly<Partial<Record<ZoneId, ZoneWorldDef>>>;
}

/** Runs `run` when the browser is idle (`requestIdleCallback`), else on the next timer tick. */
export function scheduleIdle(run: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => run(), { timeout: 2000 });
  else setTimeout(run, 0);
}

export class ZoneWorlds {
  private readonly assets: AssetLoader;
  private readonly defs: Readonly<Partial<Record<ZoneId, ZoneWorldDef>>>;
  private readonly pending = new Map<ZoneId, Promise<BuiltZoneWorld>>();
  private readonly built = new Map<ZoneId, BuiltZoneWorld>();
  private current: BuiltZoneWorld | null = null;
  private emberHeight = 1000;
  private emberFov = 70;
  /** Which zones' street lamps are lit (bit `i` is `ZONES[i]`), for worlds built after it was set too. */
  private lampMask = 0;
  /** The `elapsed` of the last `update`, for the lamp blend's own time step. */
  private lastElapsed = 0;

  constructor(assets: AssetLoader, options: ZoneWorldsOptions = {}) {
    this.assets = assets;
    this.defs = options.defs ?? ZONE_WORLDS;
  }

  /** True if the zone has a definition. */
  has(zone: ZoneId): boolean {
    return this.defs[zone] !== undefined;
  }

  /** True once `build(zone)` has finished. */
  isBuilt(zone: ZoneId): boolean {
    return this.built.has(zone);
  }

  /** The built world of a zone, or undefined while it is not built. */
  get(zone: ZoneId): BuiltZoneWorld | undefined {
    return this.built.get(zone);
  }

  /** The world now in the scene, or null before the first `activate`. */
  get active(): BuiltZoneWorld | null {
    return this.current;
  }

  /**
   * Builds a zone once: `parseLayout`, `buildLevel`, `buildColliders`, the lantern lights and the embers.
   * Calls for the same zone share one build, and a built zone returns at once. A failed build is not
   * cached, so it can be retried. Rejects for a zone without a definition and for an invalid layout.
   */
  build(zone: ZoneId): Promise<BuiltZoneWorld> {
    const pending = this.pending.get(zone);
    if (pending) return pending;
    const def = this.defs[zone];
    if (!def) return Promise.reject(new Error(`No zone world is defined for "${zone}".`));
    const promise = this.make(def).then(
      (world) => {
        this.built.set(zone, world);
        return world;
      },
      (err: unknown) => {
        this.pending.delete(zone);
        throw err;
      },
    );
    this.pending.set(zone, promise);
    return promise;
  }

  /**
   * Builds the given zones in the background, one at a time, each started from `schedule` (idle time, so
   * the frame loop keeps its budget). Zones without a definition and zones already built are skipped.
   * A failed build is swallowed here: it is retried when the zone transition starts (design "Error
   * handling"). The promise resolves when every zone was tried and never rejects.
   */
  async buildLater(zones: readonly ZoneId[], schedule: (run: () => void) => void = scheduleIdle): Promise<void> {
    for (const zone of zones) {
      if (!this.has(zone) || this.isBuilt(zone)) continue;
      await new Promise<void>((resolve) => schedule(resolve));
      try {
        await this.build(zone);
      } catch {
        // Retried at the zone transition.
      }
    }
  }

  /**
   * Swaps the zone in: removes the old level root, lantern lights and embers, adds the new ones, then
   * sets the player's world and spawn, the light pools, the shadow area and the time of day. The zone
   * must be built. Runs at a zone transition, never per frame.
   */
  activate(zone: ZoneId, stage: ZoneStage): BuiltZoneWorld {
    const world = this.built.get(zone);
    if (!world) throw new Error(`Zone "${zone}" is not built yet.`);
    const { def, level } = world;

    const old = this.current;
    if (old && old !== world) {
      stage.scene.remove(old.level.root, old.lanternLights);
      stage.overlay.remove(old.embers);
    }
    if (old !== world) {
      stage.scene.add(level.root, world.lanternLights);
      stage.overlay.add(world.embers);
    }
    this.current = world;

    stage.player.setWorld({ bvh: world.colliders.bvh, bounds: def.walkBounds, groundHeight: def.groundHeight });
    stage.player.teleport(def.spawn.x, def.spawn.z, def.spawn.yaw, 0);
    // A zone that comes into the scene shows its lamps as they should be now, without a blend.
    world.lamps?.snap();
    setLightPools(level.lightAnchors, 0, DEFAULT_LIGHT_POOLS, world.pools);
    stage.shadowArea.copy(level.bounds);
    world.lanternLights.update(stage.viewer);
    // The shadow frustum follows `shadowArea`, so the sky and lights apply the current time of day again.
    stage.timeOfDay.refresh();
    return world;
  }

  /**
   * Lights the street lamps of the zones whose bit is set in `mask` (bit `i` is `ZONES[i]`) and puts out the
   * others (requirements 26.8, 26.11, 26.13). A lamp that changes blends over 1 s in the world in the scene;
   * `instant` jumps at once, for a new run. Worlds built later start with the mask too. Runs on events.
   */
  setLampMask(mask: number, instant = false): void {
    this.lampMask = mask;
    for (const [zone, world] of this.built) world.lamps?.setLit(this.lampLit(zone), instant);
    const active = this.current;
    if (active?.lamps && instant) this.pushPools(active);
  }

  private lampLit(zone: ZoneId): boolean {
    const index = ZONES.findIndex((rule) => rule.id === zone);
    return index >= 0 && (this.lampMask & (1 << index)) !== 0;
  }

  /** Writes the lamps' pool strengths into the shader pools of the world in the scene. Allocation free. */
  private pushPools(world: BuiltZoneWorld): void {
    const lamps = world.lamps;
    if (!lamps) return;
    const first = world.level.lightAnchors.length;
    for (let i = 0; i < lamps.pools.length; i++) setPoolStrength(first + i, lamps.pools[i]!.strength);
  }

  /**
   * Per frame, for the world in the scene only: the ember clock, the lantern lights near `viewer` and the street
   * lamp blend (`elapsed` is real time, so it runs under a menu and through a zone fade). Allocation free.
   */
  update(elapsed: number, viewer: Vector3): void {
    const dt = elapsed - this.lastElapsed;
    this.lastElapsed = elapsed;
    const world = this.current;
    if (!world) return;
    world.embers.update(elapsed);
    world.lanternLights.update(viewer);
    if (world.lamps && world.lamps.update(dt)) this.pushPools(world);
  }

  /** Call on resize: applies to every built world and to the ones built later. */
  setEmberResolution(bufferHeight: number, fovDeg: number): void {
    this.emberHeight = bufferHeight;
    this.emberFov = fovDeg;
    for (const world of this.built.values()) world.embers.setResolution(bufferHeight, fovDeg);
  }

  private async make(def: ZoneWorldDef): Promise<BuiltZoneWorld> {
    // Every layout passes the parser before it reaches the scene builder.
    const entries = parseLayout(def.layout, def.layoutBounds);
    const level = await buildLevel(entries, this.assets, def.cobbles ? { cobbles: def.cobbles } : {});
    // Mortimer's radio is code made, so it joins the level root here instead of coming from the layout.
    if (def.radio) level.root.add(buildRadio(def.radio));
    // So are the Crypt door slabs. Each stays in `doors` so its station can move the slab when it opens.
    const doors: Partial<Record<DoorId, BuiltDoor>> = {};
    for (const placement of def.doors ?? []) {
      const door = buildDoorSlab(placement);
      level.root.add(door.root);
      doors[placement.id] = door;
    }
    // The openings move those slabs and light the altar when a station opens (requirements 15.4, 15.6).
    const altar = def.cryptStations?.numericAltar.anchor;
    const cryptDoors =
      def.doors !== undefined && def.doors.length > 0
        ? new CryptDoors(doors, def.doors, altar === undefined ? null : { x: altar[0], z: altar[2] }, level.root)
        : null;
    // The Bell Tower's bells are code made too: built once here, never per frame.
    const bells: BuiltBell[] = [];
    for (const placement of def.bells ?? []) {
      const bell = buildBell(placement);
      level.root.add(bell.root);
      bells.push(bell);
    }
    // The street lamps (requirement 26.10): the lamp post model instanced at `def.streetLamps`, unlit. Their poles
    // are solid, so the collider builder gets them next to the layout. They are no layout entries, so the wall
    // lanterns, window candles and jack o' lanterns of the layout stay as they are (requirement 26.9).
    const lampList = lampEntries(def.streetLamps);
    let lamps: StreetLamps | null = null;
    if (lampList.length > 0) {
      lamps = new StreetLamps(await this.assets.instantiate(LAMP_KIT), lampList);
      level.root.add(lamps.object);
    }
    const colliders = buildColliders([...entries, ...lampList]);
    // Warm light only at the lanterns nearest the camera; the rest glow through their emissive glass.
    const lanternLights = new LanternLights(level.pointLights);
    const embers = new Embers(level.lightAnchors);
    embers.setResolution(this.emberHeight, this.emberFov);
    const pools: readonly GlowPool[] = lamps ? [...lamps.pools, ...level.glowPools] : level.glowPools;
    // A world built in the background while the run is on starts with the lamps it should have.
    lamps?.setLit(this.lampLit(def.zone), true);
    return { def, level, colliders, lanternLights, embers, doors, cryptDoors, bells, lamps, pools };
  }
}
