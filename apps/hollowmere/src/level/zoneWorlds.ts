// What a zone world is made of (design 6.1). Plain data, no scene objects: `game/ZoneWorlds.ts` turns
// a definition into a built world. Every layout goes through `parseLayout` with its own bounds.
import type { WalkBounds } from '../entities/playerMath';
import type { ZoneId } from '../rules/zones';
import type { WispArea } from '../rules/wispPath';
import type { BellPlacement } from './bells';
import { BELLTOWER_WORLD } from './belltower';
import type { CobbleStreet } from './cobbles';
import type { LayoutBounds, LayoutEntry, Vec3 } from './layout';
import type { CryptStationName } from './crypt.layout';
import { CRYPT_WORLD } from './crypt';
import type { DoorPlacement } from './doorSlabs';
import { GRAVEYARD_GATE_WORLD } from './graveyardGate';
import { MARKET_STREET_WORLD } from './marketStreet';
import type { RadioPlacement } from './radioProp';

/** Where the player starts a zone. `yaw` 0 looks down -Z. */
export interface ZoneSpawn {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface ZoneWorldDef {
  readonly zone: ZoneId;
  /** Plain layout entries. Validated with `parseLayout(layout, layoutBounds)` before the build. */
  readonly layout: readonly LayoutEntry[];
  readonly layoutBounds: LayoutBounds;
  /** The player center never leaves this rectangle (minus the capsule radius). */
  readonly walkBounds: WalkBounds;
  /** Floor height at (x, z). */
  readonly groundHeight: (x: number, z: number) => number;
  /** Cobbled road built in code, when the zone has one. */
  readonly cobbles?: CobbleStreet;
  readonly spawn: ZoneSpawn;
  /** Where answer wisps drift (same shape as `WispArea`). */
  readonly wispArea: WispArea;
  /** Where the three mechanics of the non wisp types stand. */
  readonly stationAnchors: Readonly<Record<'runeAltar' | 'candleRow' | 'spiritChains', Vec3>>;
  /** The space in front of the Pumpkin Warden. Bell Tower only. */
  readonly bossAnchor?: Vec3;
  /** Center of the world parchment. */
  readonly scrollAnchor: Vec3;
  readonly skeletonSpawns: readonly Vec3[];
  /** Street lamp positions, for the dawn lamps (SHOULD tier, requirement 26.10). */
  readonly streetLamps: readonly Vec3[];
  /** Mortimer's radio, built in code and added to the level (Graveyard Gate only). */
  readonly radio?: RadioPlacement;
  /**
   * The three Crypt stations (design 3.6 `StationId`, same names as `CryptStationName`): `anchor` is the ground
   * point of the mechanic, `door` the point that shows the station is open. The Crypt only.
   */
  readonly cryptStations?: Readonly<Record<CryptStationName, { readonly anchor: Vec3; readonly door: Vec3 }>>;
  /** Code made door slabs (`buildDoorSlab`), added to the level root by `ZoneWorlds`. The Crypt only. */
  readonly doors?: readonly DoorPlacement[];
  /** Where the player leaves the zone: the exit door of the Crypt. The Crypt only. */
  readonly exit?: Vec3;
  /** Code made bells (`buildBell`), added to the level root by `ZoneWorlds`. The Bell Tower only. */
  readonly bells?: readonly BellPlacement[];
}

/**
 * The zone worlds by zone. Each zone's definition is added by its own task: Market Street in 14.3,
 * Graveyard Gate in 15, The Crypt in 22 and the Bell Tower in 24. A zone without an entry here has no
 * world yet, and `LEVEL_ZONES` lists only zones that have one.
 */
export const ZONE_WORLDS: Readonly<Partial<Record<ZoneId, ZoneWorldDef>>> = {
  graveyardGate: GRAVEYARD_GATE_WORLD,
  marketStreet: MARKET_STREET_WORLD,
  crypt: CRYPT_WORLD,
  bellTower: BELLTOWER_WORLD,
};
