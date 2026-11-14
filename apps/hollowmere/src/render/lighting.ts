import { DirectionalLight, type Vector3 } from 'three';

/**
 * The single key light (moon at night, sun at sunrise) and its shadow map
 * (art-style.md: one directional shadow map, soft but stylized).
 */
export interface KeyLightShadowSettings {
  /** Shadow map width and height in texels. */
  mapSize: number;
  /**
   * Depth offset in shadow map depth units (0 to 1 over near..far). A small negative
   * value moves the stored depth behind the surface so it stops shadowing itself.
   */
  bias: number;
  /**
   * World units the lookup moves along the surface normal. This is what clears acne
   * on surfaces that face the light at a grazing angle, like the street under a low
   * moon or the sunrise. Keep it between 1 and 4 shadow texels: less leaves stripes,
   * more detaches shadows from their casters.
   */
  normalBias: number;
  /** PCF filter radius in texels. Small keeps the edge stylized instead of blurry. */
  radius: number;
  /** Half the width and height of the orthographic shadow frustum, in meters. */
  halfExtent: number;
  near: number;
  far: number;
  /** Distance from the light target to the light, along the light direction, in meters. */
  distance: number;
}

export const DEFAULT_KEY_LIGHT_SHADOW: Readonly<KeyLightShadowSettings> = {
  mapSize: 2048,
  // 0.0005 of the 59.5 m depth range is about 3 cm.
  bias: -0.0005,
  // One texel is 24 m / 2048 = 1.2 cm, so 3 cm is about 2.5 texels.
  normalBias: 0.03,
  radius: 1.5,
  halfExtent: 12,
  near: 0.5,
  far: 60,
  distance: 25,
};

/** World size of one shadow map texel. */
export function shadowTexelSize(settings: KeyLightShadowSettings = DEFAULT_KEY_LIGHT_SHADOW): number {
  return (settings.halfExtent * 2) / settings.mapSize;
}

/** Throws if the shadow settings would bring back acne or detach shadows. */
export function validateKeyLightShadow(settings: KeyLightShadowSettings): void {
  if (!(Number.isInteger(settings.mapSize) && settings.mapSize > 0)) {
    throw new Error(`Key light shadow map size must be a positive integer, got ${settings.mapSize}.`);
  }
  if (!(settings.bias <= 0 && settings.bias > -0.005)) {
    throw new Error(`Key light shadow bias must be within -0.005 to 0, got ${settings.bias}.`);
  }
  const texels = settings.normalBias / shadowTexelSize(settings);
  if (!(texels >= 1 && texels <= 4)) {
    throw new Error(`Key light normal bias must be 1 to 4 shadow texels, got ${texels.toFixed(2)}.`);
  }
  if (!(settings.halfExtent > 0 && settings.near > 0 && settings.far > settings.near)) {
    throw new Error('Key light shadow frustum must have a positive size and near < far.');
  }
  if (!(settings.distance - settings.halfExtent > settings.near && settings.distance + settings.halfExtent < settings.far)) {
    throw new Error('Key light distance must keep the whole shadow area between near and far.');
  }
}

/** Builds the key light with its shadow set up. Color and intensity come from `TimeOfDay`. */
export function createKeyLight(settings: KeyLightShadowSettings = DEFAULT_KEY_LIGHT_SHADOW): DirectionalLight {
  validateKeyLightShadow(settings);
  const light = new DirectionalLight();
  light.name = 'key-light';
  light.castShadow = true;
  const { shadow } = light;
  shadow.mapSize.set(settings.mapSize, settings.mapSize);
  shadow.bias = settings.bias;
  shadow.normalBias = settings.normalBias;
  shadow.radius = settings.radius;
  const camera = shadow.camera;
  camera.left = -settings.halfExtent;
  camera.right = settings.halfExtent;
  camera.top = settings.halfExtent;
  camera.bottom = -settings.halfExtent;
  camera.near = settings.near;
  camera.far = settings.far;
  camera.updateProjectionMatrix();
  return light;
}

/**
 * Places the light `distance` meters from its target along `towardLight` (a unit
 * vector pointing at the moon or sun). Allocation free.
 */
export function aimKeyLight(light: DirectionalLight, towardLight: Vector3, distance: number = DEFAULT_KEY_LIGHT_SHADOW.distance): void {
  light.position.copy(light.target.position).addScaledVector(towardLight, distance);
}
