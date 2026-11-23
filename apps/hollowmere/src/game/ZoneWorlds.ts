// The built zone worlds (design 6.1). Each world is built once, cached and kept, so a zone transition,
// "Restart level" and "Play again" reuse it. One world is in the scene at a time: `activate` swaps the
// level root, the embers and the lantern lights, then points the player, the light pools, the shadow
// area and the time of day at the new world.
import type { Box3, Object3D, Vector3 } from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { CryptDoors } from '../entities/CryptDoors';
import type { PlayerOptions } from '../entities/PlayerController';
import { buildBell, type BuiltBell } from '../level/bells';
import { buildColliders, type LevelColliders } from '../level/colliders';
import { buildDoorSlab, type BuiltDoor, type DoorId } from '../level/doorSlabs';
import { parseLayout } from '../level/layout';
import { buildRadio } from '../level/radioProp';
import { buildLevel, type BuiltLevel } from '../level/SceneBuilder';
import { ZONE_WORLDS, type ZoneWorldDef } from '../level/zoneWorlds';
import { Embers } from '../render/Embers';
import { LanternLights } from '../render/lanternLights';
import { DEFAULT_LIGHT_POOLS, setLightPools } from '../render/lightPools';
import type { ZoneId } from '../rules/zones';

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
    setLightPools(level.lightAnchors, 0, DEFAULT_LIGHT_POOLS, level.glowPools);
    stage.shadowArea.copy(level.bounds);
    world.lanternLights.update(stage.viewer);
    stage.timeOfDay.refresh();
    return world;
  }

  /** Per frame, for the world in the scene only: the ember clock and the lantern lights near `viewer`. Allocation free. */
  update(elapsed: number, viewer: Vector3): void {
    const world = this.current;
    if (!world) return;
    world.embers.update(elapsed);
    world.lanternLights.update(viewer);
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
    const colliders = buildColliders(entries);
    // Warm light only at the lanterns nearest the camera; the rest glow through their emissive glass.
    const lanternLights = new LanternLights(level.pointLights);
    const embers = new Embers(level.lightAnchors);
    embers.setResolution(this.emberHeight, this.emberFov);
    return { def, level, colliders, lanternLights, embers, doors, cryptDoors, bells };
  }
}
