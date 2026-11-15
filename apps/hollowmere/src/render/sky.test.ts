import { describe, expect, it } from 'vitest';
import { BackSide, Color, Group, PerspectiveCamera, SRGBColorSpace, Vector3 } from 'three';
import { paletteColor } from './palette';
import { SKY_RENDER_ORDER, Sky } from './Sky';
import {
  DEFAULT_SKY_SETTINGS,
  MOON_FOG_GLOW_POWER,
  createSkyUniforms,
  skyDirection,
  type SkySettings,
} from './skySettings';

const COLOR_UNIFORMS = [
  'zenithColor',
  'horizonColor',
  'cloudLowColor',
  'cloudHighColor',
  'moonColor',
  'craterColor',
  'haloColor',
  'sunColor',
  'sunGlowColor',
] as const;

function withSettings(patch: Partial<SkySettings>): SkySettings {
  return { ...DEFAULT_SKY_SETTINGS, ...patch };
}

describe('skyDirection', () => {
  it('returns unit vectors with the asked elevation and heading', () => {
    const forward = skyDirection(0, 0);
    expect(forward.x).toBeCloseTo(0);
    expect(forward.y).toBeCloseTo(0);
    expect(forward.z).toBeCloseTo(-1);
    expect(skyDirection(90, 0).y).toBeCloseTo(1);
    expect(skyDirection(0, 90).x).toBeCloseTo(1);

    const dir = skyDirection(20, 18);
    expect(dir.length()).toBeCloseTo(1);
    expect(Math.asin(dir.y) * (180 / Math.PI)).toBeCloseTo(20);
  });

  it('writes into the target it is given', () => {
    const target = new Vector3();
    expect(skyDirection(30, 45, target)).toBe(target);
  });
});

describe('createSkyUniforms', () => {
  const uniforms = createSkyUniforms();

  it('takes every color from the configured palette tokens', () => {
    const { colors } = DEFAULT_SKY_SETTINGS;
    expect(uniforms.zenithColor.value.equals(paletteColor(colors.zenith))).toBe(true);
    expect(uniforms.horizonColor.value.equals(paletteColor(colors.horizon))).toBe(true);
    expect(uniforms.cloudLowColor.value.equals(paletteColor(colors.cloudLow))).toBe(true);
    expect(uniforms.cloudHighColor.value.equals(paletteColor(colors.cloudHigh))).toBe(true);
    expect(uniforms.moonColor.value.equals(paletteColor(colors.moon))).toBe(true);
    expect(uniforms.craterColor.value.equals(paletteColor(colors.crater))).toBe(true);
    expect(uniforms.haloColor.value.equals(paletteColor(colors.halo))).toBe(true);
    expect(uniforms.sunColor.value.equals(paletteColor(colors.sun))).toBe(true);
    expect(uniforms.sunGlowColor.value.equals(paletteColor(colors.sunGlow))).toBe(true);
  });

  it('defaults to the cool night sky with a mist moon, never moonlight and never purple', () => {
    expect(DEFAULT_SKY_SETTINGS.colors).toMatchObject({
      zenith: 'night-navy',
      horizon: 'dusk-teal',
      cloudLow: 'dusk-teal',
      cloudHigh: 'stone-blue',
      moon: 'mist',
    });
    const moonlight = paletteColor('moonlight');
    for (const key of COLOR_UNIFORMS) {
      const color = uniforms[key].value as Color;
      expect(color.equals(moonlight)).toBe(false);
      const { h, s } = color.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
      expect(s > 0.1 && h * 360 >= 255 && h * 360 <= 330, key).toBe(false);
    }
  });

  it('shows the moon and hides the sun below the horizon at night', () => {
    expect(uniforms.moonVisibility.value).toBe(1);
    expect(uniforms.sunVisibility.value).toBe(0);
    expect(uniforms.sunDirection.value.y).toBeLessThan(0);
    expect(uniforms.sunDirection.value.length()).toBeCloseTo(1);
  });

  it('converts angles to radians and normalizes the moon direction', () => {
    expect(uniforms.moonRadius.value).toBeCloseTo((DEFAULT_SKY_SETTINGS.moonRadiusDeg * Math.PI) / 180);
    expect(uniforms.haloRadius.value).toBeGreaterThan(uniforms.moonRadius.value);
    expect(uniforms.sunGlowRadius.value).toBeGreaterThan(uniforms.sunRadius.value);
    expect(uniforms.moonDirection.value.length()).toBeCloseTo(1);
    expect(uniforms.moonDirection.value.y).toBeGreaterThan(0);
    expect(uniforms.time.value).toBe(0);
  });

  it('rejects light only tokens and broken values', () => {
    const colors = { ...DEFAULT_SKY_SETTINGS.colors, moon: 'moonlight' as const };
    expect(() => createSkyUniforms(withSettings({ colors }))).toThrow(/light only/);
    expect(() => createSkyUniforms(withSettings({ cloudThresholds: [0.7, 0.5] }))).toThrow(/thresholds/);
    expect(() => createSkyUniforms(withSettings({ haloRadiusDeg: 2 }))).toThrow(/moon radius/);
    expect(() => createSkyUniforms(withSettings({ sunGlowRadiusDeg: 1 }))).toThrow(/sun radius/);
    expect(() => createSkyUniforms(withSettings({ sunVisibility: 2 }))).toThrow(/sunVisibility/);
    expect(() => createSkyUniforms(withSettings({ discBrightness: 0 }))).toThrow(/disc brightness/);
    expect(() => createSkyUniforms(withSettings({ farFraction: 1 }))).toThrow(/far fraction/);
    expect(() => createSkyUniforms(withSettings({ craterStrength: -0.1 }))).toThrow(/craterStrength/);
    expect(() => createSkyUniforms(withSettings({ moonFogGlow: 1.5 }))).toThrow(/moonFogGlow/);
    expect(() => createSkyUniforms(withSettings({ cloudOpacity: [0.5, 1.2] }))).toThrow(/cloud opacity/);
    expect(() => createSkyUniforms(withSettings({ cloudSoftness: 0.5 }))).toThrow(/cloud softness/);
    expect(() => createSkyUniforms(withSettings({ horizonSoftness: -1 }))).toThrow(/horizon softness/);
  });

  it('paints a cratered moon with a soft halo, soft see through clouds and moonlit mist', () => {
    const s = DEFAULT_SKY_SETTINGS;
    // Craters are painted without the disc brightness, so they read darker than the disc.
    expect(s.craterStrength).toBeGreaterThan(0);
    expect(s.discBrightness).toBeGreaterThan(1);
    expect(s.haloStrength).toBeGreaterThan(0.5);
    // Soft edges on clouds and the horizon, and clouds never fully opaque.
    expect(s.cloudSoftness).toBeGreaterThan(0.05);
    expect(s.horizonSoftness).toBeGreaterThan(0.05);
    for (const opacity of s.cloudOpacity) expect(opacity).toBeLessThan(1);
    expect(s.moonFogGlow).toBeGreaterThan(0);
    expect(uniforms.moonFogGlowPower.value).toBe(MOON_FOG_GLOW_POWER);
  });
});

describe('Sky', () => {
  it('is set up to sit behind everything and stay out of fog and outlines', () => {
    const sky = new Sky();
    expect(sky.material.side).toBe(BackSide);
    expect(sky.material.fog).toBe(false);
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.depthTest).toBe(false);
    // The normal pass override material must apply, so its front faces get culled inside the dome.
    expect(sky.material.allowOverride).toBe(true);
    expect(sky.frustumCulled).toBe(false);
    expect(sky.castShadow).toBe(false);
    expect(sky.renderOrder).toBe(SKY_RENDER_ORDER);
    expect(sky.material.uniforms).toBe(sky.uniforms);
    sky.dispose();
  });

  it('follows the camera world position and stays inside the far plane', () => {
    const sky = new Sky();
    const rig = new Group();
    const camera = new PerspectiveCamera(70, 16 / 9, 0.1, 200);
    rig.position.set(4, 0, -12);
    camera.position.set(0, 1.6, 0);
    rig.add(camera);
    rig.updateMatrixWorld(true);

    sky.followCamera(camera);

    expect(sky.position.toArray()).toEqual([4, 1.6, -12]);
    expect(sky.scale.x).toBeCloseTo(200 * DEFAULT_SKY_SETTINGS.farFraction);
    expect(sky.scale.x).toBeLessThan(camera.far);
    expect(new Vector3().setFromMatrixPosition(sky.matrixWorld).toArray()).toEqual([4, 1.6, -12]);
    sky.dispose();
  });

  it('update sets the clock in place', () => {
    const sky = new Sky();
    const uniform = sky.uniforms.time;
    sky.update(12.5);
    expect(sky.uniforms.time).toBe(uniform);
    expect(uniform.value).toBe(12.5);
    sky.dispose();
  });

  it('declares every uniform it is given in the shader', () => {
    const sky = new Sky();
    for (const name of Object.keys(sky.uniforms)) {
      expect(sky.material.fragmentShader).toMatch(new RegExp(`uniform \\w+ ${name};`));
    }
    sky.dispose();
  });
});
