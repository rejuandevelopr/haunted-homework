import { Vector4, type Vector3 } from 'three';
import { paletteColor, type PaletteToken } from './palette';

/**
 * Warm light pools on the street stones (art-style.md: a light pool every 8 to 12 m).
 *
 * Only the 4 lanterns nearest the camera get a real point light (lanternLights.ts),
 * so far lanterns used to leave the cobbles dark. Ground materials (cobbles, curbs,
 * sidewalk slabs) instead get a flat, two band toon pool under every lantern,
 * computed in the toon shader from the lantern positions: an inner pool at full
 * strength and a softer outer ring, in `pumpkin`, times the stone's own color. The
 * pools replace the point lights on those materials, so every lantern's pool looks
 * the same near and far and never pops when the point lights hand over.
 *
 * The pools follow the light anchors of the layout, so moving the lanterns (for
 * example onto wall brackets) moves the pools with them.
 *
 * Doorstep jack o' lanterns add smaller, softer glow pools (`GlowPool`) on the
 * steps and stones around them. Doorsteps are ground materials too.
 */

/**
 * Most pools the shader loops over: every lantern plus a small pool for every
 * jack o' lantern (glow pools). Lantern pools come first when there are more.
 */
export const MAX_LIGHT_POOLS = 32;

/**
 * A small pool from a low glowing prop (a jack o' lantern on a doorstep), with its
 * own radius and strength. It has no point light, so it adds no warm wash on walls.
 */
export interface GlowPool {
  readonly x: number;
  readonly z: number;
  /** Outer radius in meters. */
  readonly radius: number;
  /** Share of the lantern pool strength (1 = as bright as a lantern pool). */
  readonly strength: number;
}

export interface LightPoolSettings {
  color: PaletteToken;
  /** Light added in the inner pool, times the surface color (1 doubles a fully lit stone). */
  innerStrength: number;
  /** Light added in the outer ring. */
  outerStrength: number;
  /** Inner pool radius as a share of the outer radius. */
  innerShare: number;
  /** Outer radius per meter of flame height above the ground. */
  radiusPerHeight: number;
  minRadius: number;
  maxRadius: number;
  /** Width in meters of the soft step at each band edge (keeps the edge from aliasing). */
  edge: number;
}

export const DEFAULT_LIGHT_POOLS: Readonly<LightPoolSettings> = {
  color: 'pumpkin',
  innerStrength: 3.6,
  outerStrength: 1.6,
  innerShare: 0.5,
  // A wall lantern's flame at about 2.15 m throws a pool about 2.6 m in outer radius.
  radiusPerHeight: 1.2,
  minRadius: 1.1,
  maxRadius: 3.2,
  edge: 0.08,
};

/** Outer pool radius for a flame `height` meters above the ground. */
export function poolRadius(height: number, settings: LightPoolSettings = DEFAULT_LIGHT_POOLS): number {
  return Math.min(settings.maxRadius, Math.max(settings.minRadius, height * settings.radiusPerHeight));
}

/** Shared by every ground toon material. xz: pool center, y: strength share, w: outer radius. */
export const LIGHT_POOL_UNIFORMS = {
  hlkPools: { value: Array.from({ length: MAX_LIGHT_POOLS }, () => new Vector4()) },
  hlkPoolCount: { value: 0 },
  hlkPoolColor: { value: paletteColor(DEFAULT_LIGHT_POOLS.color) },
  hlkPoolStrength: { value: [DEFAULT_LIGHT_POOLS.innerStrength, DEFAULT_LIGHT_POOLS.outerStrength] as [number, number] },
  hlkPoolShape: { value: [DEFAULT_LIGHT_POOLS.innerShare, DEFAULT_LIGHT_POOLS.edge] as [number, number] },
};

/**
 * Puts a pool under each light anchor (flame position, radius from its height above
 * `groundY`), then the `glowPools`. Pools past `MAX_LIGHT_POOLS` are dropped, glow
 * pools first. Returns the number of pools.
 */
export function setLightPools(
  anchors: readonly Vector3[],
  groundY = 0,
  settings: LightPoolSettings = DEFAULT_LIGHT_POOLS,
  glowPools: readonly GlowPool[] = [],
): number {
  const pools = LIGHT_POOL_UNIFORMS.hlkPools.value;
  const lanterns = Math.min(anchors.length, MAX_LIGHT_POOLS);
  const count = Math.min(anchors.length + glowPools.length, MAX_LIGHT_POOLS);
  for (let i = 0; i < MAX_LIGHT_POOLS; i += 1) {
    const anchor = anchors[i];
    const glow = glowPools[i - lanterns];
    if (i < lanterns && anchor) pools[i]!.set(anchor.x, 1, anchor.z, poolRadius(anchor.y - groundY, settings));
    else if (i < count && glow) pools[i]!.set(glow.x, glow.strength, glow.z, glow.radius);
    else pools[i]!.set(0, 0, 0, 0);
  }
  LIGHT_POOL_UNIFORMS.hlkPoolCount.value = count;
  LIGHT_POOL_UNIFORMS.hlkPoolColor.value.copy(paletteColor(settings.color));
  LIGHT_POOL_UNIFORMS.hlkPoolStrength.value = [settings.innerStrength, settings.outerStrength];
  LIGHT_POOL_UNIFORMS.hlkPoolShape.value = [settings.innerShare, settings.edge];
  return count;
}

/**
 * Changes the strength share of one pool already set by `setLightPools`, in place (the street lamps blend their
 * pools in and out over a second). Does nothing for an index that holds no pool. Allocation free.
 */
export function setPoolStrength(index: number, strength: number): void {
  if (!(index >= 0 && index < LIGHT_POOL_UNIFORMS.hlkPoolCount.value)) return;
  LIGHT_POOL_UNIFORMS.hlkPools.value[index]!.y = strength;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** CPU copy of the shader's pool light at ground point (x, z), before the surface color. Keep in sync with the GLSL. */
export function poolLightAt(x: number, z: number): number {
  const [inner, outer] = LIGHT_POOL_UNIFORMS.hlkPoolStrength.value;
  const [share, edge] = LIGHT_POOL_UNIFORMS.hlkPoolShape.value;
  let light = 0;
  for (let i = 0; i < LIGHT_POOL_UNIFORMS.hlkPoolCount.value; i += 1) {
    const pool = LIGHT_POOL_UNIFORMS.hlkPools.value[i]!;
    const d = Math.hypot(x - pool.x, z - pool.z);
    const ring = 1 - smoothstep(pool.w - edge, pool.w, d);
    const core = 1 - smoothstep(pool.w * share - edge, pool.w * share, d);
    light += pool.y * (outer * ring * (1 - core) + inner * core);
  }
  return light;
}

/**
 * Highest world Y (meters) that still gets a flat pool. Street stones, curbs, sidewalk slabs and doorsteps
 * all lie below 1 m; the Crypt's slab roof (underside at about 6.5 m) is above and stays unlit.
 */
export const LIGHT_POOL_MAX_HEIGHT = 2.5;

/** Fragment helpers, included by the toon shader patch. Needs `vHlkWorldXZ` and `vHlkWorldY` (toon fog chunk). */
export const LIGHT_POOL_PARS_GLSL = /* glsl */ `
#ifdef HLK_LIGHT_POOLS
varying vec2 vHlkWorldXZ;
uniform vec4 hlkPools[ ${MAX_LIGHT_POOLS} ];
uniform int hlkPoolCount;
uniform vec3 hlkPoolColor;
uniform vec2 hlkPoolStrength;
uniform vec2 hlkPoolShape;
vec3 hlkLightPool( const in vec3 albedo ) {
  float light = 0.0;
  for ( int i = 0; i < ${MAX_LIGHT_POOLS}; i ++ ) {
    if ( i >= hlkPoolCount ) break;
    vec4 pool = hlkPools[ i ];
    float d = distance( vHlkWorldXZ, pool.xz );
    float ring = 1.0 - smoothstep( pool.w - hlkPoolShape.y, pool.w, d );
    float core = 1.0 - smoothstep( pool.w * hlkPoolShape.x - hlkPoolShape.y, pool.w * hlkPoolShape.x, d );
    light += pool.y * ( hlkPoolStrength.y * ring * ( 1.0 - core ) + hlkPoolStrength.x * core );
  }
  // Ground only: a slab above LIGHT_POOL_MAX_HEIGHT (the Crypt's roof, seen from below) gets no pool.
  return hlkPoolColor * albedo * light * ( 1.0 - step( ${LIGHT_POOL_MAX_HEIGHT.toFixed(1)}, vHlkWorldY ) );
}
#endif`;
