import { DirectionalLight, Sphere, Vector3, type Box3 } from 'three';

/**
 * The single key light (moon at night, sun at sunrise) and its shadow map
 * (art-style.md: one directional shadow map, soft but stylized).
 *
 * The shadow frustum is fitted to a play area box every time the light is aimed,
 * and both biases are derived from the fitted frustum, so they stay right when the
 * area, the light angle or the map resolution changes.
 *
 * Acne note: toon materials cast shadows from their front faces (see
 * toonMaterials.ts). With three's default (back faces), faces turned slightly away
 * from the light still get the toon mid band, but they are the casters in the map
 * and test against their own depth, which shows as heavy stripes no bias can fix.
 */
export interface KeyLightShadowSettings {
  /** Shadow map width and height in texels. */
  mapSize: number;
  /**
   * How far the lookup moves along the surface normal, in shadow texels. This is
   * what clears acne on lit faces at a grazing angle to the light. 1 to 4: less
   * leaves stripes, more detaches shadows from their casters.
   */
  normalBiasTexels: number;
  /** Depth offset in meters, turned into shadow depth units after fitting. */
  depthBiasMeters: number;
  /** PCF filter radius in texels. The toon shader thresholds the result into a hard band anyway. */
  radius: number;
  /** Extra space around the play area in the fitted frustum, in meters. */
  margin: number;
}

export const DEFAULT_KEY_LIGHT_SHADOW: Readonly<KeyLightShadowSettings> = {
  // 2048 keeps GPU memory at 16 MB (4096 would be 64 MB). Over the fitted 20 m test
  // area that is about 1.3 cm per texel.
  mapSize: 2048,
  normalBiasTexels: 2,
  depthBiasMeters: 0.02,
  radius: 1,
  margin: 0.5,
};

/** Throws if the shadow settings would bring back acne or detach shadows. */
export function validateKeyLightShadow(settings: KeyLightShadowSettings): void {
  if (!(Number.isInteger(settings.mapSize) && settings.mapSize > 0)) {
    throw new Error(`Key light shadow map size must be a positive integer, got ${settings.mapSize}.`);
  }
  if (!(settings.normalBiasTexels >= 1 && settings.normalBiasTexels <= 4)) {
    throw new Error(`Key light normal bias must be 1 to 4 shadow texels, got ${settings.normalBiasTexels}.`);
  }
  if (!(settings.depthBiasMeters >= 0 && settings.depthBiasMeters <= 0.05)) {
    throw new Error(`Key light depth bias must be 0 to 0.05 m, got ${settings.depthBiasMeters}.`);
  }
  if (!(settings.radius >= 0 && settings.margin >= 0)) {
    throw new Error('Key light shadow radius and margin must not be negative.');
  }
}

/** Builds the key light with its shadow map. Aim it with `aimKeyLight`; color and intensity come from `TimeOfDay`. */
export function createKeyLight(settings: KeyLightShadowSettings = DEFAULT_KEY_LIGHT_SHADOW): DirectionalLight {
  validateKeyLightShadow(settings);
  const light = new DirectionalLight();
  light.name = 'key-light';
  light.castShadow = true;
  light.shadow.mapSize.set(settings.mapSize, settings.mapSize);
  light.shadow.radius = settings.radius;
  return light;
}

/** World size of one shadow texel for the light's current frustum. */
export function shadowTexelSize(light: DirectionalLight): number {
  const camera = light.shadow.camera;
  return Math.max(camera.right - camera.left, camera.top - camera.bottom) / light.shadow.mapSize.x;
}

const _center = new Vector3();
const _corner = new Vector3();
const _sphere = new Sphere();

/**
 * Aims the light along `towardLight` (unit vector pointing at the moon or sun) at
 * the center of `area`, fits the orthographic shadow frustum tightly around the
 * area as seen from the light, and sets both biases from the fitted frustum.
 * Allocation free.
 *
 * `area` must hold every shadow caster and every receiver that should show a
 * shadow. The light and its target must sit directly under the scene (no parent
 * transform), which is how main.ts adds them.
 */
export function aimKeyLight(
  light: DirectionalLight,
  towardLight: Vector3,
  area: Box3,
  settings: KeyLightShadowSettings = DEFAULT_KEY_LIGHT_SHADOW,
): void {
  area.getCenter(_center);
  const radius = area.getBoundingSphere(_sphere).radius;
  light.target.position.copy(_center);
  // Outside the area, so the whole area is in front of the shadow camera.
  light.position.copy(_center).addScaledVector(towardLight, radius + settings.margin + 1);

  // Same placement three uses for the shadow camera (LightShadow.updateMatrices).
  const camera = light.shadow.camera;
  camera.position.copy(light.position);
  camera.lookAt(_center);
  camera.updateMatrixWorld();

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  const { min, max } = area;
  for (let i = 0; i < 8; i += 1) {
    _corner
      .set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
      .applyMatrix4(camera.matrixWorldInverse);
    minX = Math.min(minX, _corner.x);
    minY = Math.min(minY, _corner.y);
    minZ = Math.min(minZ, _corner.z);
    maxX = Math.max(maxX, _corner.x);
    maxY = Math.max(maxY, _corner.y);
    maxZ = Math.max(maxZ, _corner.z);
  }

  const m = settings.margin;
  camera.left = minX - m;
  camera.right = maxX + m;
  camera.bottom = minY - m;
  camera.top = maxY + m;
  // The camera looks down -Z, so distances are -z.
  camera.near = Math.max(0.01, -maxZ - m);
  camera.far = -minZ + m;
  camera.updateProjectionMatrix();

  light.shadow.normalBias = settings.normalBiasTexels * shadowTexelSize(light);
  light.shadow.bias = -settings.depthBiasMeters / (camera.far - camera.near);
}
