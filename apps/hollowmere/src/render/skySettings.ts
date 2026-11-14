import { Color, Vector2, Vector3, type IUniform } from 'three';
import { LIGHT_ONLY_TOKENS, paletteColor, type PaletteToken } from './palette';

/**
 * Settings for the painted sky dome (design.md, Sky). Pure data plus the uniform
 * factory, so it is unit testable without WebGL.
 *
 * Moon color: art-style.md keeps `moonlight` for the key light only, never a
 * surface, so the moon disc is painted in `bone` (the palest surface token).
 */
export interface SkyColors {
  /** Sky above the horizon band. */
  zenith: PaletteToken;
  /** The band just above the horizon. Matches the fog so far buildings melt into it. */
  horizon: PaletteToken;
  /** Thin cloud band. */
  cloudLow: PaletteToken;
  /** Thick cloud band. */
  cloudHigh: PaletteToken;
  moon: PaletteToken;
  halo: PaletteToken;
}

export interface SkySettings {
  colors: SkyColors;
  /** Moon height above the horizon, in degrees. */
  moonElevationDeg: number;
  /** Moon heading in degrees. 0 looks down -Z, positive turns toward +X. */
  moonAzimuthDeg: number;
  /** Angular radius of the moon disc, in degrees. The real moon is 0.25; this one is big. */
  moonRadiusDeg: number;
  /** Angular radius where the halo has faded out, in degrees. Must be above the moon radius. */
  haloRadiusDeg: number;
  /** 0 = no halo, 1 = the halo fully covers the sky next to the disc. */
  haloStrength: number;
  /** Height (direction y, 0 to 1) where the horizon band ends and the zenith color starts. */
  horizonHeight: number;
  /** Cloud density where the thin band starts and where the thick band starts (0 to 1, ascending). */
  cloudThresholds: readonly [number, number];
  /** Cloud noise frequency. Higher means more, smaller clouds. */
  cloudScale: number;
  /** Cloud drift in noise units per second. */
  cloudDrift: readonly [number, number];
  /** Dome radius as a fraction of the camera far plane, so the dome never clips. */
  farFraction: number;
}

export const DEFAULT_SKY_SETTINGS: Readonly<SkySettings> = {
  colors: {
    zenith: 'night-deep',
    horizon: 'night-purple',
    cloudLow: 'night-purple',
    cloudHigh: 'dusk-plum',
    moon: 'bone',
    halo: 'dusk-plum',
  },
  // Low enough to sit in frame when looking down the street (70 degree vertical fov).
  moonElevationDeg: 20,
  moonAzimuthDeg: 18,
  moonRadiusDeg: 4.5,
  haloRadiusDeg: 14,
  haloStrength: 0.55,
  horizonHeight: 0.12,
  cloudThresholds: [0.55, 0.7],
  cloudScale: 1.6,
  cloudDrift: [0.02, 0.006],
  farFraction: 0.9,
};

const DEG = Math.PI / 180;

/**
 * Unit direction toward a point on the sky. Writes into `target` (no allocation).
 * Azimuth 0 looks down -Z, positive turns toward +X.
 */
export function skyDirection(elevationDeg: number, azimuthDeg: number, target: Vector3 = new Vector3()): Vector3 {
  const el = elevationDeg * DEG;
  const az = azimuthDeg * DEG;
  const flat = Math.cos(el);
  return target.set(Math.sin(az) * flat, Math.sin(el), -Math.cos(az) * flat);
}

/** Throws if the settings would break the look rules or the shader. */
export function validateSkySettings(settings: SkySettings): void {
  for (const [slot, token] of Object.entries(settings.colors) as [keyof SkyColors, PaletteToken][]) {
    if (LIGHT_ONLY_TOKENS.includes(token)) {
      throw new Error(`Sky color "${slot}" uses light only token "${token}". Pick a surface token.`);
    }
  }
  const [low, high] = settings.cloudThresholds;
  if (!(low > 0 && low < high && high < 1)) {
    throw new Error(`Sky cloud thresholds must satisfy 0 < low < high < 1, got [${low}, ${high}].`);
  }
  if (!(settings.moonRadiusDeg > 0 && settings.haloRadiusDeg > settings.moonRadiusDeg && settings.haloRadiusDeg < 90)) {
    throw new Error('Sky moon radius must be positive and below the halo radius (under 90 degrees).');
  }
  if (!(settings.haloStrength >= 0 && settings.haloStrength <= 1)) {
    throw new Error(`Sky halo strength must be within 0 to 1, got ${settings.haloStrength}.`);
  }
  if (!(settings.horizonHeight >= 0 && settings.horizonHeight < 1)) {
    throw new Error(`Sky horizon height must be within 0 to 1, got ${settings.horizonHeight}.`);
  }
  if (!(settings.farFraction > 0 && settings.farFraction < 1)) {
    throw new Error(`Sky far fraction must be within 0 to 1 (exclusive), got ${settings.farFraction}.`);
  }
  if (!(settings.cloudScale > 0) || !settings.cloudDrift.every(Number.isFinite)) {
    throw new Error('Sky cloud scale must be positive and the drift finite.');
  }
}

/** Uniforms of the sky shader. A type alias (not an interface) so it fits ShaderMaterial. */
export type SkyUniforms = {
  zenithColor: IUniform<Color>;
  horizonColor: IUniform<Color>;
  cloudLowColor: IUniform<Color>;
  cloudHighColor: IUniform<Color>;
  moonColor: IUniform<Color>;
  haloColor: IUniform<Color>;
  moonDirection: IUniform<Vector3>;
  /** Radians. */
  moonRadius: IUniform<number>;
  /** Radians. */
  haloRadius: IUniform<number>;
  haloStrength: IUniform<number>;
  horizonHeight: IUniform<number>;
  cloudThresholds: IUniform<Vector2>;
  cloudScale: IUniform<number>;
  cloudDrift: IUniform<Vector2>;
  /** Seconds. Drives the cloud drift. */
  time: IUniform<number>;
};

/** Builds the sky uniforms. Colors come only from palette tokens (linear working space). */
export function createSkyUniforms(settings: SkySettings = DEFAULT_SKY_SETTINGS): SkyUniforms {
  validateSkySettings(settings);
  const { colors } = settings;
  return {
    zenithColor: { value: paletteColor(colors.zenith) },
    horizonColor: { value: paletteColor(colors.horizon) },
    cloudLowColor: { value: paletteColor(colors.cloudLow) },
    cloudHighColor: { value: paletteColor(colors.cloudHigh) },
    moonColor: { value: paletteColor(colors.moon) },
    haloColor: { value: paletteColor(colors.halo) },
    moonDirection: { value: skyDirection(settings.moonElevationDeg, settings.moonAzimuthDeg) },
    moonRadius: { value: settings.moonRadiusDeg * DEG },
    haloRadius: { value: settings.haloRadiusDeg * DEG },
    haloStrength: { value: settings.haloStrength },
    horizonHeight: { value: settings.horizonHeight },
    cloudThresholds: { value: new Vector2(settings.cloudThresholds[0], settings.cloudThresholds[1]) },
    cloudScale: { value: settings.cloudScale },
    cloudDrift: { value: new Vector2(settings.cloudDrift[0], settings.cloudDrift[1]) },
    time: { value: 0 },
  };
}
