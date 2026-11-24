// Street lamp placement (requirement 26.10): plain data and pure helpers, no scene objects.
// `entities/StreetLamps.ts` turns the entries into one instanced mesh per zone; `game/ZoneWorlds.ts` also hands
// them to the collider builder, so a lamp's pole is solid like any other prop.
import { DEFAULT_LIGHT_POOLS, poolRadius } from '../render/lightPools';
import type { PlacedEntry, Vec3 } from './layout';
import { lightAnchors } from './SceneBuilder';

/** The registered model of every street lamp (`post_lantern.glb`, ASSETS.md). */
export const LAMP_KIT = 'lamp_post' as const;

/**
 * Turn that points the lamp's arm, and so its lantern, toward the center line of the zone (x = 0). The model's
 * arm reaches along +Z; Ry(t) turns +Z to (sin t, cos t). A lamp on the center line keeps its arm along +Z.
 */
export function lampYaw(x: number): number {
  if (Math.abs(x) < 0.5) return 0;
  return x > 0 ? -Math.PI / 2 : Math.PI / 2;
}

/** One lamp per position, arm toward the center line. */
export function lampEntries(positions: readonly Vec3[]): PlacedEntry[] {
  return positions.map((pos) => ({ kit: LAMP_KIT, pos, rotY: lampYaw(pos[0]), rotZ: 0, scale: 1 }));
}

/** A lit lamp's pool on the ground (the same shape as `GlowPool`), with its strength written in place while it blends. */
export interface LampPool {
  readonly x: number;
  readonly z: number;
  /** Outer radius in meters: the pool of a flame at the lamp's height, like a wall lantern's. */
  readonly radius: number;
  /** 0 unlit, 1 as bright as a lantern pool. */
  strength: number;
}

/** An unlit pool for every lamp, centered under its flame. */
export function lampPools(entries: readonly PlacedEntry[]): LampPool[] {
  // The radius follows the flame's world height, like `setLightPools` does for the lanterns of the layout.
  return lightAnchors(entries).map((anchor) => ({
    x: anchor.x,
    z: anchor.z,
    radius: poolRadius(anchor.y, DEFAULT_LIGHT_POOLS),
    strength: 0,
  }));
}
