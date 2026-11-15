import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Box3, FogExp2, HemisphereLight, Vector3 } from 'three';
import { createKeyLight } from './lighting';
import { paletteColor } from './palette';
import { createSkyUniforms, DEFAULT_SKY_SETTINGS } from './skySettings';
import {
  DEFAULT_TIME_OF_DAY,
  NIGHT,
  SUNRISE,
  TimeOfDay,
  TimeOfDayCurve,
  clampTimeOfDay,
  createTimeOfDayState,
  validateTimeOfDay,
  type TimeOfDayKey,
} from './timeOfDay';

function createTargets() {
  return {
    sky: { uniforms: createSkyUniforms() },
    fog: new FogExp2(0x000000),
    hemisphere: new HemisphereLight(),
    keyLight: createKeyLight(),
    shadowArea: new Box3(new Vector3(-10, 0, -10), new Vector3(10, 3, 10)),
  };
}

const curve = new TimeOfDayCurve();
const nightKey = DEFAULT_TIME_OF_DAY.keys[0]!;
const sunriseKey = DEFAULT_TIME_OF_DAY.keys[DEFAULT_TIME_OF_DAY.keys.length - 1]!;

describe('clampTimeOfDay', () => {
  it('clamps to 0..1 and treats NaN as night', () => {
    expect(clampTimeOfDay(-1)).toBe(NIGHT);
    expect(clampTimeOfDay(2)).toBe(SUNRISE);
    expect(clampTimeOfDay(0.4)).toBe(0.4);
    expect(clampTimeOfDay(Number.NaN)).toBe(NIGHT);
  });
});

describe('TimeOfDayCurve', () => {
  it('starts on the default night sky so the first frame never jumps', () => {
    const s = curve.sample(NIGHT, createTimeOfDayState());
    const { colors } = DEFAULT_SKY_SETTINGS;
    expect(s.zenith.equals(paletteColor(colors.zenith))).toBe(true);
    expect(s.horizon.equals(paletteColor(colors.horizon))).toBe(true);
    expect(s.cloudLow.equals(paletteColor(colors.cloudLow))).toBe(true);
    expect(s.cloudHigh.equals(paletteColor(colors.cloudHigh))).toBe(true);
    expect(s.moonVisibility).toBe(DEFAULT_SKY_SETTINGS.moonVisibility);
    expect(s.sunVisibility).toBe(DEFAULT_SKY_SETTINGS.sunVisibility);
  });

  it('is lit by the moon at night and by the sun at sunrise', () => {
    const night = curve.sample(NIGHT, createTimeOfDayState());
    expect(night.keyColor.equals(paletteColor('moonlight'))).toBe(true);
    expect(night.keyDirection.angleTo(night.moonDirection)).toBeCloseTo(0);
    expect(night.fogColor.equals(paletteColor('dusk-teal'))).toBe(true);

    const sunrise = curve.sample(SUNRISE, createTimeOfDayState());
    expect(sunrise.keyColor.equals(paletteColor('sun'))).toBe(true);
    expect(sunrise.zenith.equals(paletteColor('day-sky'))).toBe(true);
    expect(sunrise.horizon.equals(paletteColor('dawn-horizon'))).toBe(true);
    expect(sunrise.keyDirection.angleTo(sunrise.sunDirection)).toBeCloseTo(0);
    expect(sunrise.sunDirection.y).toBeGreaterThan(0);
    expect(sunrise.moonVisibility).toBe(0);
  });

  it('hits every key exactly and writes into the state it is given', () => {
    const out = createTimeOfDayState();
    for (const key of DEFAULT_TIME_OF_DAY.keys) {
      expect(curve.sample(key.at, out)).toBe(out);
      expect(out.zenith.equals(paletteColor(key.zenith))).toBe(true);
      expect(out.fogDensity).toBeCloseTo(key.fogDensity);
      expect(out.keyIntensity).toBeCloseTo(key.keyIntensity);
    }
  });

  /** **Validates: Requirements 3** (the key light always comes from the sky, fog stays sane) */
  it('property: for any time of day the key light shines from above and values stay in range', () => {
    const out = createTimeOfDayState();
    fc.assert(
      fc.property(fc.double({ min: -1, max: 2, noNaN: true }), (t) => {
        curve.sample(t, out);
        expect(out.keyDirection.length()).toBeCloseTo(1);
        expect(out.keyDirection.y).toBeGreaterThan(0);
        expect(out.moonVisibility).toBeGreaterThanOrEqual(0);
        expect(out.moonVisibility).toBeLessThanOrEqual(1);
        expect(out.sunVisibility).toBeGreaterThanOrEqual(0);
        expect(out.sunVisibility).toBeLessThanOrEqual(1);
        expect(out.fogDensity).toBeGreaterThan(0);
        expect(out.fogDensity).toBeLessThanOrEqual(nightKey.fogDensity);
        expect(out.fogDensity).toBeGreaterThanOrEqual(sunriseKey.fogDensity);
      }),
    );
  });

  it('rejects keys out of order, off the 0..1 ends, or painting the sky in moonlight', () => {
    const keys = DEFAULT_TIME_OF_DAY.keys;
    const withKeys = (k: readonly TimeOfDayKey[]) => ({ ...DEFAULT_TIME_OF_DAY, keys: k });
    expect(() => validateTimeOfDay(withKeys([keys[0]!]))).toThrow(/two keys/);
    expect(() => validateTimeOfDay(withKeys([{ ...keys[0]!, at: 0.1 }, ...keys.slice(1)]))).toThrow(/start at 0/);
    expect(() => validateTimeOfDay(withKeys([keys[0]!, { ...keys[1]!, at: 0 }, keys[2]!]))).toThrow(/after key/);
    expect(() => validateTimeOfDay(withKeys([{ ...keys[0]!, fog: 'moonlight' }, ...keys.slice(1)]))).toThrow(/light only/);
    expect(() => validateTimeOfDay(withKeys([{ ...keys[0]!, sunVisibility: 2 }, ...keys.slice(1)]))).toThrow(/sunVisibility/);
  });
});

describe('TimeOfDay', () => {
  it('applies the night look on construction', () => {
    const targets = createTargets();
    const timeOfDay = new TimeOfDay(targets);
    expect(timeOfDay.value).toBe(NIGHT);
    expect(targets.fog.color.equals(paletteColor('dusk-teal'))).toBe(true);
    expect(targets.fog.density).toBeCloseTo(nightKey.fogDensity);
    expect(targets.hemisphere.color.equals(paletteColor(nightKey.hemisphereSky))).toBe(true);
    expect(targets.hemisphere.groundColor.equals(paletteColor(nightKey.hemisphereGround))).toBe(true);
    expect(targets.keyLight.color.equals(paletteColor('moonlight'))).toBe(true);
    expect(targets.keyLight.position.y).toBeGreaterThan(0);
  });

  it('blends sky, fog and lights in place as it is scrubbed toward sunrise', () => {
    const targets = createTargets();
    const zenith = targets.sky.uniforms.zenithColor.value;
    const fogColor = targets.fog.color;
    const timeOfDay = new TimeOfDay(targets);

    timeOfDay.scrub(0.3);
    expect(timeOfDay.value).toBeCloseTo(0.3);
    expect(targets.sky.uniforms.zenithColor.value).toBe(zenith);
    expect(targets.fog.color).toBe(fogColor);
    expect(zenith.equals(paletteColor(nightKey.zenith))).toBe(false);

    timeOfDay.scrub(5);
    expect(timeOfDay.value).toBe(SUNRISE);
    expect(zenith.equals(paletteColor('day-sky'))).toBe(true);
    expect(targets.keyLight.color.equals(paletteColor('sun'))).toBe(true);
    expect(targets.sky.uniforms.sunVisibility.value).toBe(1);
    expect(targets.sky.uniforms.moonVisibility.value).toBe(0);

    timeOfDay.scrub(-5);
    expect(timeOfDay.value).toBe(NIGHT);
    expect(zenith.equals(paletteColor(nightKey.zenith))).toBe(true);
  });

  it('points the moonlit mist at the moon and fades it out by sunrise', () => {
    const fogGlow = { hlkFogGlowDirection: { value: new Vector3() }, hlkFogGlowStrength: { value: -1 } };
    const targets = { ...createTargets(), fogGlow };
    const timeOfDay = new TimeOfDay(targets);
    expect(fogGlow.hlkFogGlowStrength.value).toBe(nightKey.moonFogGlow);
    expect(targets.sky.uniforms.moonFogGlow.value).toBe(nightKey.moonFogGlow);
    expect(fogGlow.hlkFogGlowDirection.value.angleTo(targets.sky.uniforms.moonDirection.value)).toBeCloseTo(0);
    expect(nightKey.moonFogGlow).toBe(DEFAULT_SKY_SETTINGS.moonFogGlow);

    timeOfDay.set(SUNRISE);
    expect(fogGlow.hlkFogGlowStrength.value).toBe(0);
    expect(targets.sky.uniforms.moonFogGlow.value).toBe(0);
  });
});
