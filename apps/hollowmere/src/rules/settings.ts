// Pure: player settings, parsing and saving as JSON text (design 3.13). Event time, immutable.
// No DOM, no three.js: the storage itself lives in storage.ts.

export interface Settings {
  /** Multiplier of `LOOK_SENSITIVITY`, 0.25 to 3. */
  readonly sensitivity: number;
  readonly highContrast: boolean;
  /** 0 to 1. */
  readonly volume: number;
  readonly subtitles: boolean;
  /** Mortimer's live voice (questions, right and wrong answers). Off keeps the subtitles only. */
  readonly voice: boolean;
  readonly relaxed: boolean;
  /** Never true together with `relaxed`. */
  readonly midnight: boolean;
}

export const SETTINGS_KEY = 'hollowmere.settings.v1';

export const SENSITIVITY_MIN = 0.25;
export const SENSITIVITY_MAX = 3;

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 1,
  highContrast: false,
  volume: 0.7,
  subtitles: true,
  voice: true,
  relaxed: false,
  midnight: false,
};

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function numberField(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

function booleanField(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Reads settings from saved text. Text that is missing, is not JSON or is not an object gives the defaults.
 * A field that is missing or has the wrong type gets its default; a number out of range is clamped.
 * When both `relaxed` and `midnight` are true, `relaxed` wins.
 */
export function parseSettings(raw: string | null): Settings {
  let data: unknown = null;
  if (raw !== null) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return DEFAULT_SETTINGS;
  const o = data as Record<string, unknown>;
  const relaxed = booleanField(o.relaxed, DEFAULT_SETTINGS.relaxed);
  const midnight = relaxed ? false : booleanField(o.midnight, DEFAULT_SETTINGS.midnight);
  return {
    sensitivity: numberField(o.sensitivity, DEFAULT_SETTINGS.sensitivity, SENSITIVITY_MIN, SENSITIVITY_MAX),
    highContrast: booleanField(o.highContrast, DEFAULT_SETTINGS.highContrast),
    volume: numberField(o.volume, DEFAULT_SETTINGS.volume, 0, 1),
    subtitles: booleanField(o.subtitles, DEFAULT_SETTINGS.subtitles),
    voice: booleanField(o.voice, DEFAULT_SETTINGS.voice),
    relaxed,
    midnight,
  };
}

/** Writes settings as JSON text with a fixed key order. */
export function serializeSettings(s: Settings): string {
  return JSON.stringify({
    sensitivity: s.sensitivity,
    highContrast: s.highContrast,
    volume: s.volume,
    subtitles: s.subtitles,
    voice: s.voice,
    relaxed: s.relaxed,
    midnight: s.midnight,
  });
}

/**
 * Returns settings with one value changed. Numbers are clamped to their range (a number that is not finite keeps the old value).
 * Turning `relaxed` or `midnight` on turns the other one off.
 */
export function withSetting<K extends keyof Settings>(s: Settings, key: K, value: Settings[K]): Settings {
  let v: Settings[keyof Settings] = value;
  if (key === 'sensitivity') {
    v = numberField(value, s.sensitivity, SENSITIVITY_MIN, SENSITIVITY_MAX);
  } else if (key === 'volume') {
    v = numberField(value, s.volume, 0, 1);
  }
  const next: Settings = { ...s, [key]: v };
  if (key === 'relaxed' && next.relaxed) return { ...next, midnight: false };
  if (key === 'midnight' && next.midnight) return { ...next, relaxed: false };
  return next;
}
