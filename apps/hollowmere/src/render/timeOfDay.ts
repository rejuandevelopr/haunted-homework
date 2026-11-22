import {
  Color,
  LinearSRGBColorSpace,
  Vector3,
  type Box3,
  type DirectionalLight,
  type FogExp2,
  type HemisphereLight,
} from 'three';
import { aimKeyLight, DEFAULT_KEY_LIGHT_SHADOW, type KeyLightShadowSettings } from './lighting';
import { LIGHT_ONLY_TOKENS, paletteColor, type ColorToken, type PaletteToken } from './palette';
import { DEFAULT_SKY_SETTINGS, skyDirection, type SkyUniforms } from './skySettings';

/**
 * Time of day (art-style.md and game-design.md, Time of day). One number drives
 * the whole atmosphere: 0 is night, 1 is sunrise. It blends the sky colors, the
 * moon and the sun, the fog, the hemisphere light and the key light between keys.
 */
export const NIGHT = 0;
export const SUNRISE = 1;

/** The look at one point on the 0 (night) to 1 (sunrise) scale. */
export interface TimeOfDayKey {
  /** Position on the scale. The first key sits at 0, the last at 1. */
  at: number;
  zenith: ColorToken;
  horizon: ColorToken;
  cloudLow: ColorToken;
  cloudHigh: ColorToken;
  fog: ColorToken;
  /** FogExp2 density per meter. */
  fogDensity: number;
  /** Ground hugging mist (toonMaterials.ts, HEIGHT_FOG_UNIFORMS): extinction per meter at street level. */
  heightFogDensity: number;
  hemisphereSky: ColorToken;
  hemisphereGround: ColorToken;
  hemisphereIntensity: number;
  keyColor: ColorToken;
  keyIntensity: number;
  /** 0 = the key light shines from the moon, 1 = from the sun. */
  keyFromSun: number;
  moonElevationDeg: number;
  moonVisibility: number;
  /** Moonlit mist toward the moon, in the sky horizon and the fog (skySettings.ts moonFogGlow), 0 to 1. */
  moonFogGlow: number;
  sunElevationDeg: number;
  sunVisibility: number;
}

export interface TimeOfDaySettings {
  keys: readonly TimeOfDayKey[];
  moonAzimuthDeg: number;
  sunAzimuthDeg: number;
}

/** Night key. Its sky matches DEFAULT_SKY_SETTINGS so the first frame never jumps. */
const NIGHT_KEY: TimeOfDayKey = {
  at: NIGHT,
  zenith: 'night-navy',
  horizon: 'dusk-teal',
  cloudLow: 'dusk-teal',
  cloudHigh: 'stone-blue',
  fog: 'dusk-teal',
  // Distance fog alone: about 84 % faded at the street end, 40 m away: 1 - exp(-(40 * 0.034)^2),
  // so the far houses read as flat teal silhouettes. Still light up close: 16 % at 12 m.
  fogDensity: 0.034,
  // Plus the mist layer: at street level the far end is about 95 % fog, while roofs
  // 9 m up barely gain any, so they keep their silhouettes (fogFactorAt).
  heightFogDensity: 0.03,
  // Dim moon and ambient, so the street reads dark navy and the lantern pools carry the light.
  hemisphereSky: 'dusk-teal',
  hemisphereGround: 'stone-blue',
  hemisphereIntensity: 0.45,
  keyColor: 'moonlight',
  keyIntensity: 0.7,
  keyFromSun: 0,
  moonElevationDeg: DEFAULT_SKY_SETTINGS.moonElevationDeg,
  moonVisibility: 1,
  moonFogGlow: DEFAULT_SKY_SETTINGS.moonFogGlow,
  sunElevationDeg: DEFAULT_SKY_SETTINGS.sunElevationDeg,
  sunVisibility: 0,
};

/** Dawn: the sky turns blue, the horizon glows orange, the sun is still below the horizon. */
const DAWN_KEY: TimeOfDayKey = {
  at: 0.6,
  zenith: 'dawn-sky',
  horizon: 'dawn-horizon',
  cloudLow: 'stone-blue',
  cloudHigh: 'mist',
  fog: 'stone-blue',
  fogDensity: 0.022,
  heightFogDensity: 0.022,
  hemisphereSky: 'dawn-sky',
  hemisphereGround: 'stone-blue',
  hemisphereIntensity: 0.9,
  keyColor: 'moonlight',
  keyIntensity: 1.1,
  keyFromSun: 0.35,
  moonElevationDeg: 20,
  moonVisibility: 0.6,
  // The fog is stone-blue now and the sun glow takes over the street end.
  moonFogGlow: 0.25,
  sunElevationDeg: -3,
  sunVisibility: 1,
};

/** Sunrise: day sky overhead, the sun just above the street end, the moon gone. */
const SUNRISE_KEY: TimeOfDayKey = {
  at: SUNRISE,
  zenith: 'day-sky',
  horizon: 'dawn-horizon',
  cloudLow: 'mist',
  cloudHigh: 'candle',
  fog: 'mist',
  fogDensity: 0.016,
  heightFogDensity: 0.01,
  hemisphereSky: 'day-sky',
  hemisphereGround: 'stone-blue',
  hemisphereIntensity: 1.4,
  keyColor: 'sun',
  keyIntensity: 2.6,
  keyFromSun: 1,
  moonElevationDeg: 14,
  moonVisibility: 0,
  moonFogGlow: 0,
  sunElevationDeg: 8,
  sunVisibility: 1,
};

export const DEFAULT_TIME_OF_DAY: Readonly<TimeOfDaySettings> = {
  keys: [NIGHT_KEY, DAWN_KEY, SUNRISE_KEY],
  moonAzimuthDeg: DEFAULT_SKY_SETTINGS.moonAzimuthDeg,
  sunAzimuthDeg: DEFAULT_SKY_SETTINGS.sunAzimuthDeg,
};

/** How fast the debug key scrubs time of day, in units per second (a full sweep takes 4 s). */
export const TIME_OF_DAY_SCRUB_RATE = 0.25;

/** Clamps to 0..1. NaN counts as night. */
export function clampTimeOfDay(value: number): number {
  return Number.isNaN(value) ? NIGHT : Math.min(SUNRISE, Math.max(NIGHT, value));
}

const COLOR_SLOTS = ['zenith', 'horizon', 'cloudLow', 'cloudHigh', 'fog', 'hemisphereSky', 'hemisphereGround', 'keyColor'] as const;
/** Slots painted on screen (sky and fog). Light only tokens are not allowed there. */
const PAINTED_SLOTS = ['zenith', 'horizon', 'cloudLow', 'cloudHigh', 'fog'] as const;
const UNIT_SLOTS = ['keyFromSun', 'moonVisibility', 'moonFogGlow', 'sunVisibility'] as const;
const NON_NEGATIVE_SLOTS = ['fogDensity', 'heightFogDensity', 'hemisphereIntensity', 'keyIntensity'] as const;

/** Throws if the keys are out of order or hold values the renderer cannot use. */
export function validateTimeOfDay(settings: TimeOfDaySettings): void {
  const { keys } = settings;
  if (keys.length < 2) throw new Error('Time of day needs at least two keys.');
  if (keys[0]!.at !== NIGHT || keys[keys.length - 1]!.at !== SUNRISE) {
    throw new Error('Time of day keys must start at 0 (night) and end at 1 (sunrise).');
  }
  keys.forEach((key, index) => {
    if (index > 0 && !(key.at > keys[index - 1]!.at)) {
      throw new Error(`Time of day key ${index} must come after key ${index - 1}.`);
    }
    for (const slot of PAINTED_SLOTS) {
      if (LIGHT_ONLY_TOKENS.includes(key[slot] as PaletteToken)) {
        throw new Error(`Time of day key ${index} paints "${slot}" with light only token "${key[slot]}".`);
      }
    }
    for (const slot of UNIT_SLOTS) {
      if (!(key[slot] >= 0 && key[slot] <= 1)) throw new Error(`Time of day key ${index} ${slot} must be within 0 to 1.`);
    }
    for (const slot of NON_NEGATIVE_SLOTS) {
      if (!(key[slot] >= 0)) throw new Error(`Time of day key ${index} ${slot} must not be negative.`);
    }
  });
}

/** The blended look for one time of day. Every field is written in place. */
export interface TimeOfDayState {
  zenith: Color;
  horizon: Color;
  cloudLow: Color;
  cloudHigh: Color;
  fogColor: Color;
  fogDensity: number;
  heightFogDensity: number;
  hemisphereSky: Color;
  hemisphereGround: Color;
  hemisphereIntensity: number;
  keyColor: Color;
  keyIntensity: number;
  /** Unit vector pointing toward the key light. */
  keyDirection: Vector3;
  moonDirection: Vector3;
  moonVisibility: number;
  moonFogGlow: number;
  sunDirection: Vector3;
  sunVisibility: number;
}

export function createTimeOfDayState(): TimeOfDayState {
  return {
    zenith: new Color(),
    horizon: new Color(),
    cloudLow: new Color(),
    cloudHigh: new Color(),
    fogColor: new Color(),
    fogDensity: 0,
    heightFogDensity: 0,
    hemisphereSky: new Color(),
    hemisphereGround: new Color(),
    hemisphereIntensity: 0,
    keyColor: new Color(),
    keyIntensity: 0,
    keyDirection: new Vector3(),
    moonDirection: new Vector3(),
    moonVisibility: 0,
    moonFogGlow: 0,
    sunDirection: new Vector3(),
    sunVisibility: 0,
  };
}

type ResolvedKey = Omit<TimeOfDayKey, (typeof COLOR_SLOTS)[number]> & Record<(typeof COLOR_SLOTS)[number], Color>;

/** Exact at both ends (f = 0 gives a, f = 1 gives b), unlike a + (b - a) * f. */
function lerp(a: number, b: number, f: number): number {
  return a * (1 - f) + b * f;
}

function mixColor(out: Color, a: Color, b: Color, f: number): void {
  out.setRGB(lerp(a.r, b.r, f), lerp(a.g, b.g, f), lerp(a.b, b.b, f), LinearSRGBColorSpace);
}

/**
 * The time of day keys with their colors resolved once, so sampling never
 * allocates. Colors blend in the linear working space.
 */
export class TimeOfDayCurve {
  private readonly keys: readonly ResolvedKey[];
  private readonly moonAzimuthDeg: number;
  private readonly sunAzimuthDeg: number;

  constructor(settings: TimeOfDaySettings = DEFAULT_TIME_OF_DAY) {
    validateTimeOfDay(settings);
    this.keys = settings.keys.map((key) => {
      const resolved = { ...key } as unknown as ResolvedKey;
      for (const slot of COLOR_SLOTS) resolved[slot] = paletteColor(key[slot]);
      return resolved;
    });
    this.moonAzimuthDeg = settings.moonAzimuthDeg;
    this.sunAzimuthDeg = settings.sunAzimuthDeg;
  }

  /** Writes the look at `timeOfDay` (clamped to 0..1) into `out` and returns it. Allocation free. */
  sample(timeOfDay: number, out: TimeOfDayState): TimeOfDayState {
    const t = clampTimeOfDay(timeOfDay);
    const { keys } = this;
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1]!.at) i += 1;
    const a = keys[i]!;
    const b = keys[i + 1]!;
    const f = Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at)));

    mixColor(out.zenith, a.zenith, b.zenith, f);
    mixColor(out.horizon, a.horizon, b.horizon, f);
    mixColor(out.cloudLow, a.cloudLow, b.cloudLow, f);
    mixColor(out.cloudHigh, a.cloudHigh, b.cloudHigh, f);
    mixColor(out.fogColor, a.fog, b.fog, f);
    out.fogDensity = lerp(a.fogDensity, b.fogDensity, f);
    out.heightFogDensity = lerp(a.heightFogDensity, b.heightFogDensity, f);
    mixColor(out.hemisphereSky, a.hemisphereSky, b.hemisphereSky, f);
    mixColor(out.hemisphereGround, a.hemisphereGround, b.hemisphereGround, f);
    out.hemisphereIntensity = lerp(a.hemisphereIntensity, b.hemisphereIntensity, f);
    mixColor(out.keyColor, a.keyColor, b.keyColor, f);
    out.keyIntensity = lerp(a.keyIntensity, b.keyIntensity, f);
    out.moonVisibility = lerp(a.moonVisibility, b.moonVisibility, f);
    out.moonFogGlow = lerp(a.moonFogGlow, b.moonFogGlow, f);
    out.sunVisibility = lerp(a.sunVisibility, b.sunVisibility, f);
    skyDirection(lerp(a.moonElevationDeg, b.moonElevationDeg, f), this.moonAzimuthDeg, out.moonDirection);
    skyDirection(lerp(a.sunElevationDeg, b.sunElevationDeg, f), this.sunAzimuthDeg, out.sunDirection);
    out.keyDirection
      .lerpVectors(out.moonDirection, out.sunDirection, lerp(a.keyFromSun, b.keyFromSun, f))
      .normalize();
    return out;
  }
}

/** What `TimeOfDay` drives. Structural, so tests can pass plain objects. */
export interface TimeOfDayTargets {
  sky: { readonly uniforms: SkyUniforms };
  fog: FogExp2;
  hemisphere: HemisphereLight;
  keyLight: DirectionalLight;
  /** Box around every shadow caster and receiver. The shadow frustum is fitted to it. */
  shadowArea: Box3;
  /** Height fog density uniform (toonMaterials.ts HEIGHT_FOG_UNIFORMS.hlkHeightFogDensity). Optional. */
  heightFogDensity?: { value: number };
  /** Moonlit mist uniforms (toonMaterials.ts FOG_GLOW_UNIFORMS). Optional. */
  fogGlow?: { hlkFogGlowDirection: { value: Vector3 }; hlkFogGlowStrength: { value: number } };
}

export interface TimeOfDayOptions {
  curve?: TimeOfDayCurve;
  /** Key light shadow settings. Pass the same ones given to `createKeyLight`. */
  keyLightShadow?: KeyLightShadowSettings;
}

/**
 * Holds the one time of day value for the scene and pushes the blended look into
 * the sky, fog and lights whenever it changes. Allocation free after construction.
 */
export class TimeOfDay {
  readonly state: TimeOfDayState = createTimeOfDayState();
  private readonly targets: TimeOfDayTargets;
  private readonly curve: TimeOfDayCurve;
  private readonly keyLightShadow: KeyLightShadowSettings;
  private current = Number.NaN;

  constructor(targets: TimeOfDayTargets, initial: number = NIGHT, options: TimeOfDayOptions = {}) {
    this.targets = targets;
    this.curve = options.curve ?? new TimeOfDayCurve();
    this.keyLightShadow = options.keyLightShadow ?? DEFAULT_KEY_LIGHT_SHADOW;
    this.set(initial);
  }

  /** 0 = night, 1 = sunrise. */
  get value(): number {
    return this.current;
  }

  /** Sets the time of day (clamped to 0..1) and applies it. Does nothing if unchanged. */
  set(value: number): void {
    const t = clampTimeOfDay(value);
    if (t === this.current) return;
    this.current = t;
    this.apply(this.curve.sample(t, this.state));
  }

  /**
   * Applies the current value again even though it did not change. Call it after `shadowArea` changed
   * (a new zone), so the shadow frustum refits.
   */
  refresh(): void {
    this.apply(this.curve.sample(this.current, this.state));
  }

  /** Moves the time of day by `delta` (negative goes back toward night). */
  scrub(delta: number): void {
    this.set(this.current + delta);
  }

  private apply(s: TimeOfDayState): void {
    const { sky, fog, hemisphere, keyLight } = this.targets;
    const u = sky.uniforms;
    u.zenithColor.value.copy(s.zenith);
    u.horizonColor.value.copy(s.horizon);
    u.cloudLowColor.value.copy(s.cloudLow);
    u.cloudHighColor.value.copy(s.cloudHigh);
    u.moonDirection.value.copy(s.moonDirection);
    u.moonVisibility.value = s.moonVisibility;
    u.moonFogGlow.value = s.moonFogGlow;
    u.sunDirection.value.copy(s.sunDirection);
    u.sunVisibility.value = s.sunVisibility;

    fog.color.copy(s.fogColor);
    fog.density = s.fogDensity;
    if (this.targets.heightFogDensity) this.targets.heightFogDensity.value = s.heightFogDensity;
    const { fogGlow } = this.targets;
    if (fogGlow) {
      fogGlow.hlkFogGlowDirection.value.copy(s.moonDirection);
      fogGlow.hlkFogGlowStrength.value = s.moonFogGlow;
    }

    hemisphere.color.copy(s.hemisphereSky);
    hemisphere.groundColor.copy(s.hemisphereGround);
    hemisphere.intensity = s.hemisphereIntensity;

    keyLight.color.copy(s.keyColor);
    keyLight.intensity = s.keyIntensity;
    aimKeyLight(keyLight, s.keyDirection, this.targets.shadowArea, this.keyLightShadow);
  }
}
