import { Color, Vector2, Vector3, type IUniform } from 'three';
import { LIGHT_ONLY_TOKENS, paletteColor, type ColorToken, type PaletteToken } from './palette';

/**
 * Settings for the painted sky dome (design.md, Sky). Pure data plus the uniform
 * factory, so it is unit testable without WebGL.
 *
 * The defaults are the night look (timeOfDay 0). `TimeOfDay` blends the colors,
 * the moon and the sun from there toward sunrise.
 *
 * Moon color: art-style.md keeps `moonlight` for the key light only, so the moon
 * disc is painted in `mist` and brightened by `discBrightness`, which makes it the
 * palest thing in the night sky.
 */
export interface SkyColors {
  /** Sky above the horizon band. */
  zenith: ColorToken;
  /** The band just above the horizon. Matches the fog at night so far buildings melt into it. */
  horizon: ColorToken;
  /** Thin cloud band. */
  cloudLow: ColorToken;
  /** Thick cloud band. */
  cloudHigh: ColorToken;
  moon: ColorToken;
  /** Crater patches on the moon disc. Painted without `discBrightness`, so they read darker than the disc. */
  crater: ColorToken;
  halo: ColorToken;
  sun: ColorToken;
  /** Warm glow around the sun as it nears the horizon. */
  sunGlow: ColorToken;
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
  /** 0 = flat disc, 1 = craters fully in the crater color. */
  craterStrength: number;
  /** How far clouds near the moon lean toward the halo color (lit cloud tops), 0 to 1. */
  cloudMoonGlow: number;
  /**
   * Moonlit mist: how far the horizon band (and the fog, see toonMaterials.ts
   * FOG_GLOW_UNIFORMS) leans toward the halo color when looking toward the moon, 0 to 1.
   * `TimeOfDay` drives it per key.
   */
  moonFogGlow: number;
  /** 0 = moon and halo hidden, 1 = fully shown. */
  moonVisibility: number;
  /** Sun height above the horizon, in degrees. Negative is below the horizon (only the glow shows). */
  sunElevationDeg: number;
  /** Sun heading in degrees, same convention as the moon. */
  sunAzimuthDeg: number;
  /** Angular radius of the sun disc, in degrees. */
  sunRadiusDeg: number;
  /** Angular radius of the outer glow ring, in degrees. Must be above the sun radius. */
  sunGlowRadiusDeg: number;
  /** 0 = no glow, 1 = the inner glow ring fully covers the sky. */
  sunGlowStrength: number;
  /** 0 = sun and glow hidden, 1 = fully shown. */
  sunVisibility: number;
  /** HDR multiplier for the moon and sun discs. Above 1 the sun disc blooms. */
  discBrightness: number;
  /** Height (direction y, 0 to 1) where the horizon band ends and the zenith color starts. */
  horizonHeight: number;
  /** Half width (direction y) of the soft blend from horizon to zenith. 0 = hard edge. */
  horizonSoftness: number;
  /** Cloud density where the thin band starts and where the thick band starts (0 to 1, ascending). */
  cloudThresholds: readonly [number, number];
  /** Half width (in density) of each cloud band's soft edge. 0 = hard edge. */
  cloudSoftness: number;
  /** Opacity of the thin and the thick cloud band (0 to 1), so they read as mist. */
  cloudOpacity: readonly [number, number];
  /** Cloud noise frequency. Higher means more, smaller clouds. */
  cloudScale: number;
  /** Cloud drift in noise units per second. */
  cloudDrift: readonly [number, number];
  /** Dome radius as a fraction of the camera far plane, so the dome never clips. */
  farFraction: number;
}

export const DEFAULT_SKY_SETTINGS: Readonly<SkySettings> = {
  colors: {
    zenith: 'night-navy',
    horizon: 'dusk-teal',
    cloudLow: 'dusk-teal',
    cloudHigh: 'stone-blue',
    moon: 'mist',
    crater: 'mist',
    halo: 'mist',
    sun: 'sun',
    sunGlow: 'dawn-horizon',
  },
  // Low enough to sit framed at the street end (70 degree vertical fov, so the top of a
  // level view is 35 degrees up), high enough that shadows stay short: a caster throws
  // a shadow 1 / tan(26) = 2.05 times its height (it was 2.75 at 20 degrees).
  moonElevationDeg: 26,
  // Close to straight down the street (-Z), so the moon sits in the gap between the
  // rooftops at the far end (street.layout.ts). At 18 degrees the right hand roofs hid it.
  moonAzimuthDeg: 4,
  moonRadiusDeg: 4.5,
  // A bright glow hugging the disc plus a wide faint one, both soft (street.jpg).
  haloRadiusDeg: 16,
  haloStrength: 0.7,
  // Craters in plain mist on the brightened mist disc: visible, but still a pale moon.
  craterStrength: 0.7,
  cloudMoonGlow: 0.6,
  // The street end glows pale teal under the moon, the rest of the fog stays dusk-teal.
  moonFogGlow: 0.5,
  moonVisibility: 1,
  // Below the horizon at night. It rises at the street end, left of the moon, inside
  // the rooftop gap (at -20 degrees the left hand houses hid it).
  sunElevationDeg: -10,
  sunAzimuthDeg: -4,
  sunRadiusDeg: 3.5,
  sunGlowRadiusDeg: 28,
  sunGlowStrength: 0.6,
  sunVisibility: 0,
  discBrightness: 1.7,
  // The teal horizon band reaches above the far rooftops and melts into the navy
  // zenith, so the fogged houses at the street end sink into it.
  horizonHeight: 0.16,
  horizonSoftness: 0.1,
  // Soft mist banks instead of hard edged blobs: wide edges, partly see through.
  cloudThresholds: [0.42, 0.56],
  cloudSoftness: 0.1,
  cloudOpacity: [0.8, 0.7],
  cloudScale: 1.6,
  cloudDrift: [0.02, 0.006],
  farFraction: 0.9,
};

const DEG = Math.PI / 180;

/**
 * Falloff of the moonlit mist glow: weight = max(dot(view, moon), 0) ^ power.
 * Shared by the sky horizon and the fog, so far houses melt into the sky behind them.
 * At 8 a level view down the street (26 degrees below the moon) gets 43 %, the
 * cobbles at your feet almost nothing.
 */
export const MOON_FOG_GLOW_POWER = 8;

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

function isUnit(value: number): boolean {
  return value >= 0 && value <= 1;
}

/** Throws if the settings would break the look rules or the shader. */
export function validateSkySettings(settings: SkySettings): void {
  for (const [slot, token] of Object.entries(settings.colors) as [keyof SkyColors, ColorToken][]) {
    if (LIGHT_ONLY_TOKENS.includes(token as PaletteToken)) {
      throw new Error(`Sky color "${slot}" uses light only token "${token}". Pick a surface or sky token.`);
    }
  }
  const [low, high] = settings.cloudThresholds;
  if (!(low > 0 && low < high && high < 1)) {
    throw new Error(`Sky cloud thresholds must satisfy 0 < low < high < 1, got [${low}, ${high}].`);
  }
  if (!(settings.moonRadiusDeg > 0 && settings.haloRadiusDeg > settings.moonRadiusDeg && settings.haloRadiusDeg < 90)) {
    throw new Error('Sky moon radius must be positive and below the halo radius (under 90 degrees).');
  }
  if (!(settings.sunRadiusDeg > 0 && settings.sunGlowRadiusDeg > settings.sunRadiusDeg && settings.sunGlowRadiusDeg < 90)) {
    throw new Error('Sky sun radius must be positive and below the sun glow radius (under 90 degrees).');
  }
  for (const key of [
    'haloStrength',
    'craterStrength',
    'cloudMoonGlow',
    'moonFogGlow',
    'moonVisibility',
    'sunGlowStrength',
    'sunVisibility',
  ] as const) {
    if (!isUnit(settings[key])) {
      throw new Error(`Sky ${key} must be within 0 to 1, got ${settings[key]}.`);
    }
  }
  if (!settings.cloudOpacity.every(isUnit)) {
    throw new Error(`Sky cloud opacity must be within 0 to 1, got [${settings.cloudOpacity.join(', ')}].`);
  }
  // Each soft edge must stay inside the 0..1 density range (the two edges may overlap).
  if (!(settings.cloudSoftness >= 0 && settings.cloudSoftness < Math.min(low, 1 - high))) {
    throw new Error(`Sky cloud softness must be at least 0 and keep both band edges inside 0 to 1, got ${settings.cloudSoftness}.`);
  }
  if (!(settings.horizonSoftness >= 0 && settings.horizonSoftness < 0.5)) {
    throw new Error(`Sky horizon softness must be within 0 to 0.5, got ${settings.horizonSoftness}.`);
  }
  if (!(settings.discBrightness > 0)) {
    throw new Error(`Sky disc brightness must be positive, got ${settings.discBrightness}.`);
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
  craterColor: IUniform<Color>;
  haloColor: IUniform<Color>;
  sunColor: IUniform<Color>;
  sunGlowColor: IUniform<Color>;
  moonDirection: IUniform<Vector3>;
  /** Radians. */
  moonRadius: IUniform<number>;
  /** Radians. */
  haloRadius: IUniform<number>;
  haloStrength: IUniform<number>;
  craterStrength: IUniform<number>;
  cloudMoonGlow: IUniform<number>;
  moonFogGlow: IUniform<number>;
  moonFogGlowPower: IUniform<number>;
  moonVisibility: IUniform<number>;
  sunDirection: IUniform<Vector3>;
  /** Radians. */
  sunRadius: IUniform<number>;
  /** Radians. */
  sunGlowRadius: IUniform<number>;
  sunGlowStrength: IUniform<number>;
  sunVisibility: IUniform<number>;
  discBrightness: IUniform<number>;
  horizonHeight: IUniform<number>;
  horizonSoftness: IUniform<number>;
  cloudThresholds: IUniform<Vector2>;
  cloudSoftness: IUniform<number>;
  cloudOpacity: IUniform<Vector2>;
  cloudScale: IUniform<number>;
  cloudDrift: IUniform<Vector2>;
  /** Seconds. Drives the cloud drift. */
  time: IUniform<number>;
};

/** Builds the sky uniforms. Colors come only from named tokens (linear working space). */
export function createSkyUniforms(settings: SkySettings = DEFAULT_SKY_SETTINGS): SkyUniforms {
  validateSkySettings(settings);
  const { colors } = settings;
  return {
    zenithColor: { value: paletteColor(colors.zenith) },
    horizonColor: { value: paletteColor(colors.horizon) },
    cloudLowColor: { value: paletteColor(colors.cloudLow) },
    cloudHighColor: { value: paletteColor(colors.cloudHigh) },
    moonColor: { value: paletteColor(colors.moon) },
    craterColor: { value: paletteColor(colors.crater) },
    haloColor: { value: paletteColor(colors.halo) },
    sunColor: { value: paletteColor(colors.sun) },
    sunGlowColor: { value: paletteColor(colors.sunGlow) },
    moonDirection: { value: skyDirection(settings.moonElevationDeg, settings.moonAzimuthDeg) },
    moonRadius: { value: settings.moonRadiusDeg * DEG },
    haloRadius: { value: settings.haloRadiusDeg * DEG },
    haloStrength: { value: settings.haloStrength },
    craterStrength: { value: settings.craterStrength },
    cloudMoonGlow: { value: settings.cloudMoonGlow },
    moonFogGlow: { value: settings.moonFogGlow },
    moonFogGlowPower: { value: MOON_FOG_GLOW_POWER },
    moonVisibility: { value: settings.moonVisibility },
    sunDirection: { value: skyDirection(settings.sunElevationDeg, settings.sunAzimuthDeg) },
    sunRadius: { value: settings.sunRadiusDeg * DEG },
    sunGlowRadius: { value: settings.sunGlowRadiusDeg * DEG },
    sunGlowStrength: { value: settings.sunGlowStrength },
    sunVisibility: { value: settings.sunVisibility },
    discBrightness: { value: settings.discBrightness },
    horizonHeight: { value: settings.horizonHeight },
    horizonSoftness: { value: settings.horizonSoftness },
    cloudThresholds: { value: new Vector2(settings.cloudThresholds[0], settings.cloudThresholds[1]) },
    cloudSoftness: { value: settings.cloudSoftness },
    cloudOpacity: { value: new Vector2(settings.cloudOpacity[0], settings.cloudOpacity[1]) },
    cloudScale: { value: settings.cloudScale },
    cloudDrift: { value: new Vector2(settings.cloudDrift[0], settings.cloudDrift[1]) },
    time: { value: 0 },
  };
}
