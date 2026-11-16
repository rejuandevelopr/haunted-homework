import { Group, PointLight, Vector2, type Vector3 } from 'three';
import { paletteColor, type PaletteToken } from './palette';

/**
 * Warm light pools (art-style.md: warm light only from lanterns and candles).
 * Only the lanterns nearest the camera get a real point light, from a fixed pool,
 * so the shader's light count never changes (no recompiles). Every other lantern
 * reads through its emissive glass and bloom.
 *
 * A pooled light fades out as its lantern's distance nears the first lantern left
 * out, so a light hands over to the next lantern at zero brightness, never popping.
 */
export interface LanternLightSettings {
  /** Point lights in the pool (design.md: 3 or 4). */
  count: number;
  color: PaletteToken;
  /** Candela at full strength. */
  intensity: number;
  /** Cut off range in meters. */
  distance: number;
  decay: number;
  /** Meters over which a light fades out before its lantern drops out of the nearest set. */
  fadeBand: number;
}

export const DEFAULT_LANTERN_LIGHTS: Readonly<LanternLightSettings> = {
  count: 4,
  // Candle yellow times stone-blue comes out olive grey; pumpkin keeps the pools
  // reading orange on the blue stone, like the concept.
  color: 'pumpkin',
  // Physical falloff with a short range: a pool under and beside each lantern that
  // ends within about 6 m, so pools 10 m apart stay separate instead of washing the
  // street. Toon diffuse is albedo / pi and stone-blue is dark (about 0.1 linear),
  // hence the high candela.
  intensity: 110,
  distance: 6.5,
  decay: 2,
  fadeBand: 5,
};

/**
 * Wall pools (task 12.10): on walls and props the lantern point lights are drawn as
 * two hard toon bands round each lantern instead of their smooth falloff. With the
 * smooth falloff a lantern tinted the whole facade tan out to about 5 m (stone-blue
 * plus pumpkin), so the walls lost their cool blue. With bands, a wall stays plain
 * moonlit blue outside the pool, then steps to a warm ring and a warmer core, like
 * the ground pools (lightPools.ts) and the concept's glow round each bracket lantern.
 *
 * The band edges are set as distances from the point light. The light sits about
 * 1.85 m in front of the wall (wallLanterns.ts WALL_LANTERN_LIGHT), so on a flat wall
 * facing it the core reaches about 1.3 m round the lantern and the ring about 2.4 m,
 * a little smaller than the lantern's pool on the stones. The jutting upper story is
 * closer to the light, so the pool there is wider.
 * Faces turned from the light fall a toon step (the ramp) and get a band less.
 * The added light is `color` times the surface's own color times the band strength,
 * capped at `innerStrength`, so pumpkins, wax and plaster close to a lantern never
 * burn out (they used to get 20 times their albedo right next to a light).
 */
export interface WallPoolSettings {
  color: PaletteToken;
  /** Light to surface distance (m) where the core ends, for a surface facing the light. */
  innerDistance: number;
  /** Light to surface distance (m) where the ring ends. */
  outerDistance: number;
  /** Light added in the core, times the surface color. */
  innerStrength: number;
  /** Light added in the ring. */
  outerStrength: number;
}

export const DEFAULT_WALL_POOLS: Readonly<WallPoolSettings> = {
  color: 'pumpkin',
  innerDistance: 2.25,
  outerDistance: 3,
  innerStrength: 3,
  outerStrength: 1.3,
};

/** CPU copy of three's `getDistanceAttenuation` (physical lights). */
export function lanternFalloff(distance: number, range: number, decay: number): number {
  let falloff = 1 / Math.max(distance ** decay, 0.01);
  if (range > 0) {
    const t = Math.min(1, Math.max(0, 1 - (distance / range) ** 4));
    falloff *= t * t;
  }
  return falloff;
}

/** Shared by every wall and prop toon material (toonMaterials.ts). */
export const WALL_POOL_UNIFORMS = {
  hlkWallPoolColor: { value: paletteColor(DEFAULT_WALL_POOLS.color) },
  /** Falloff (times the toon ramp) where the core (x) and the ring (y) start. */
  hlkWallPoolLevels: { value: new Vector2() },
  /** Core (x) and ring (y) strength. */
  hlkWallPoolStrength: { value: new Vector2() },
  /** Brightest channel of a pool light at full strength, so a fading light dims its pool instead of shrinking it. */
  hlkLanternFull: { value: 1 },
};

/** Writes the wall pool uniforms for lights with `lights` settings. */
export function setWallPools(
  lights: LanternLightSettings = DEFAULT_LANTERN_LIGHTS,
  wall: WallPoolSettings = DEFAULT_WALL_POOLS,
): void {
  if (!(wall.innerDistance > 0 && wall.innerDistance < wall.outerDistance && wall.outerDistance < lights.distance)) {
    throw new Error(
      `Wall pool distances must satisfy 0 < inner < outer < light range, got ${wall.innerDistance}, ${wall.outerDistance}, ${lights.distance}.`,
    );
  }
  const u = WALL_POOL_UNIFORMS;
  u.hlkWallPoolColor.value.copy(paletteColor(wall.color));
  u.hlkWallPoolLevels.value.set(
    lanternFalloff(wall.innerDistance, lights.distance, lights.decay),
    lanternFalloff(wall.outerDistance, lights.distance, lights.decay),
  );
  u.hlkWallPoolStrength.value.set(wall.innerStrength, wall.outerStrength);
  const color = paletteColor(lights.color);
  u.hlkLanternFull.value = lights.intensity * Math.max(color.r, color.g, color.b);
}
setWallPools();

/**
 * CPU copy of the shader's wall pool from one light, before the surface color (no
 * edge smoothing). `ramp` is the toon ramp step for the face (1 facing the light),
 * `fade` the light's handover strength (0 to 1). Keep in sync with the GLSL.
 */
export function wallPoolAt(distance: number, ramp = 1, fade = 1, lights: LanternLightSettings = DEFAULT_LANTERN_LIGHTS): number {
  const level = ramp * lanternFalloff(distance, lights.distance, lights.decay);
  const { x: innerLevel, y: outerLevel } = WALL_POOL_UNIFORMS.hlkWallPoolLevels.value;
  const { x: inner, y: outer } = WALL_POOL_UNIFORMS.hlkWallPoolStrength.value;
  const band = level >= innerLevel ? inner : level >= outerLevel ? outer : 0;
  return Math.min(1, Math.max(0, fade)) * band;
}

/** Fragment helpers for the wall pool, included by the toon shader patch. */
export const WALL_POOL_PARS_GLSL = /* glsl */ `
#if !defined( HLK_LIGHT_POOLS ) && !defined( HLK_CHARACTER )
uniform vec3 hlkWallPoolColor;
uniform vec2 hlkWallPoolLevels;
uniform vec2 hlkWallPoolStrength;
uniform float hlkLanternFull;
// Two hard bands from a light's falloff; the edge is smoothed over about one pixel.
float hlkWallPoolBand( const in float level ) {
  float w = min( fwidth( level ), hlkWallPoolLevels.y * 0.5 );
  float ring = smoothstep( hlkWallPoolLevels.y - w, hlkWallPoolLevels.y + w, level );
  float core = smoothstep( hlkWallPoolLevels.x - w, hlkWallPoolLevels.x + w, level );
  return hlkWallPoolStrength.y * ring + ( hlkWallPoolStrength.x - hlkWallPoolStrength.y ) * core;
}
#endif`;

/**
 * Per point light, inside three's point light loop (after `getPointLightInfo`): adds
 * this light's band, dimmed by its handover fade. Toon ramp times distance falloff,
 * so a face turned from the lantern drops a band.
 */
export const WALL_POOL_LIGHT_GLSL = /* glsl */ `
		#if !defined( HLK_LIGHT_POOLS ) && !defined( HLK_CHARACTER )
		{
			float hlkLevel = getGradientIrradiance( geometryNormal, directLight.direction ).r
				* getDistanceAttenuation( length( pointLight.position - geometryPosition ), pointLight.distance, pointLight.decay );
			float hlkFade = saturate( max( pointLight.color.r, max( pointLight.color.g, pointLight.color.b ) ) / hlkLanternFull );
			hlkWallPool += hlkFade * hlkWallPoolBand( hlkLevel );
		}
		#endif`;

/**
 * Picks the `count` anchors nearest `from` and writes their indices (nearest first)
 * into `outIndex` and their distances into `outDistance`. Returns the distance of the
 * nearest anchor left out (Infinity if every anchor fits). Allocation free.
 */
export function nearestAnchors(
  anchors: readonly Vector3[],
  from: Vector3,
  count: number,
  outIndex: Int32Array,
  outDistance: Float32Array,
): number {
  const n = Math.min(count, anchors.length);
  let firstLeftOut = Infinity;
  for (let i = 0; i < n; i += 1) {
    outIndex[i] = -1;
    outDistance[i] = Infinity;
  }
  for (let a = 0; a < anchors.length; a += 1) {
    let d = anchors[a]!.distanceTo(from);
    let index = a;
    // Insertion into the sorted top n; whatever falls off the end is a candidate for "first left out".
    for (let slot = 0; slot < n; slot += 1) {
      if (d < outDistance[slot]!) {
        const swapD = outDistance[slot]!;
        const swapI = outIndex[slot]!;
        outDistance[slot] = d;
        outIndex[slot] = index;
        d = swapD;
        index = swapI;
      }
    }
    if (index >= 0 && d < firstLeftOut) firstLeftOut = d;
  }
  return firstLeftOut;
}

/** 0..1 strength of a pooled light, from its distance and the first lantern left out. */
export function handoverFade(distance: number, firstLeftOut: number, fadeBand: number): number {
  if (!Number.isFinite(firstLeftOut)) return 1;
  return Math.min(1, Math.max(0, (firstLeftOut - distance) / fadeBand));
}

export class LanternLights extends Group {
  readonly lights: readonly PointLight[];
  private readonly anchors: readonly Vector3[];
  private readonly settings: LanternLightSettings;
  private readonly index: Int32Array;
  private readonly distance: Float32Array;

  constructor(
    anchors: readonly Vector3[],
    settings: LanternLightSettings = DEFAULT_LANTERN_LIGHTS,
    wallPools: WallPoolSettings = DEFAULT_WALL_POOLS,
  ) {
    super();
    if (!(Number.isInteger(settings.count) && settings.count > 0)) {
      throw new Error(`Lantern light count must be a positive integer, got ${settings.count}.`);
    }
    // The wall pool bands follow these lights' strength, range and decay.
    setWallPools(settings, wallPools);
    this.name = 'lantern-lights';
    this.anchors = anchors;
    this.settings = settings;
    this.index = new Int32Array(settings.count);
    this.distance = new Float32Array(settings.count);
    const lights: PointLight[] = [];
    for (let i = 0; i < settings.count; i += 1) {
      const light = new PointLight(paletteColor(settings.color), 0, settings.distance, settings.decay);
      light.name = `lantern-light-${i}`;
      light.castShadow = false;
      lights.push(light);
      this.add(light);
    }
    this.lights = lights;
  }

  /** Moves the pool to the lanterns nearest `viewer`. Call once per frame. Allocation free. */
  update(viewer: Vector3): void {
    const { anchors, settings, index, distance, lights } = this;
    const firstLeftOut = nearestAnchors(anchors, viewer, settings.count, index, distance);
    for (let i = 0; i < lights.length; i += 1) {
      const light = lights[i]!;
      const anchor = i < anchors.length ? anchors[index[i]!] : undefined;
      if (!anchor) {
        light.intensity = 0;
        continue;
      }
      light.position.copy(anchor);
      light.intensity = settings.intensity * handoverFade(distance[i]!, firstLeftOut, settings.fadeBand);
    }
  }
}
