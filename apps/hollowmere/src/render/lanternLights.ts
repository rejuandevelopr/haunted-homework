import { Group, PointLight, type Vector3 } from 'three';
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

  constructor(anchors: readonly Vector3[], settings: LanternLightSettings = DEFAULT_LANTERN_LIGHTS) {
    super();
    if (!(Number.isInteger(settings.count) && settings.count > 0)) {
      throw new Error(`Lantern light count must be a positive integer, got ${settings.count}.`);
    }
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
