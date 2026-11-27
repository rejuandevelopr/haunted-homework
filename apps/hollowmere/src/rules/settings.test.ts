import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, serializeSettings, SETTINGS_KEY, withSetting } from './settings';

describe('settings', () => {
  it('has the documented defaults and key', () => {
    expect(SETTINGS_KEY).toBe('hollowmere.settings.v1');
    expect(DEFAULT_SETTINGS).toEqual({
      sensitivity: 1,
      highContrast: false,
      volume: 0.7,
      subtitles: true,
      voice: true,
      relaxed: false,
      midnight: false,
    });
  });

  it('saves the voice switch, and settings saved before it existed keep the voice on', () => {
    expect(parseSettings(serializeSettings({ ...DEFAULT_SETTINGS, voice: false })).voice).toBe(false);
    expect(parseSettings('{"volume":0.2}').voice).toBe(true);
    expect(parseSettings('{"voice":"no"}').voice).toBe(true);
    expect(withSetting(DEFAULT_SETTINGS, 'voice', false).voice).toBe(false);
  });

  it('gives the defaults for missing, broken or non object text', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('42')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('null')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('[1,2]')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps good fields and defaults the bad ones', () => {
    const s = parseSettings('{"sensitivity":2,"highContrast":"yes","volume":0.2,"subtitles":false}');
    expect(s).toEqual({ ...DEFAULT_SETTINGS, sensitivity: 2, volume: 0.2, subtitles: false });
  });

  it('clamps numbers that are out of range', () => {
    expect(parseSettings('{"sensitivity":99,"volume":-4}')).toEqual({ ...DEFAULT_SETTINGS, sensitivity: 3, volume: 0 });
    expect(parseSettings('{"sensitivity":0,"volume":7}')).toEqual({ ...DEFAULT_SETTINGS, sensitivity: 0.25, volume: 1 });
    expect(parseSettings('{"sensitivity":1e999}').sensitivity).toBe(1);
  });

  it('lets relaxed win when saved text has both modes on', () => {
    const s = parseSettings('{"relaxed":true,"midnight":true}');
    expect(s.relaxed).toBe(true);
    expect(s.midnight).toBe(false);
  });

  it('withSetting changes one value, clamps, and keeps the two modes exclusive', () => {
    expect(withSetting(DEFAULT_SETTINGS, 'highContrast', true).highContrast).toBe(true);
    expect(withSetting(DEFAULT_SETTINGS, 'sensitivity', 10).sensitivity).toBe(3);
    expect(withSetting(DEFAULT_SETTINGS, 'volume', -1).volume).toBe(0);
    expect(withSetting(DEFAULT_SETTINGS, 'volume', Number.NaN).volume).toBe(DEFAULT_SETTINGS.volume);

    const relaxed = withSetting(DEFAULT_SETTINGS, 'relaxed', true);
    expect(relaxed.midnight).toBe(false);
    const midnight = withSetting(relaxed, 'midnight', true);
    expect(midnight.midnight).toBe(true);
    expect(midnight.relaxed).toBe(false);
    // Turning one off leaves the other as it is.
    expect(withSetting(midnight, 'relaxed', false).midnight).toBe(true);
  });

  it('does not change the settings it was given', () => {
    const before = serializeSettings(DEFAULT_SETTINGS);
    withSetting(DEFAULT_SETTINGS, 'relaxed', true);
    expect(serializeSettings(DEFAULT_SETTINGS)).toBe(before);
  });
});
