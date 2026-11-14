import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_PIXEL_RATIO,
  DEFAULT_POST_SETTINGS,
  POST_EFFECT_ORDER,
  clampPixelRatio,
  outlineThicknessPx,
} from './postSettings';
import { PALETTE_TOKENS } from './palette';

describe('post effect order', () => {
  it('matches design.md: outline, bloom, color grade, vignette, tone mapping', () => {
    expect([...POST_EFFECT_ORDER]).toEqual(['outline', 'bloom', 'colorGrade', 'vignette', 'toneMapping']);
  });
});

describe('outlineThicknessPx', () => {
  it('is 2 px at 1080p', () => {
    expect(outlineThicknessPx(1080)).toBe(2);
  });

  it('scales with the buffer height', () => {
    expect(outlineThicknessPx(1440)).toBeCloseTo(2.6667, 3);
    expect(outlineThicknessPx(2160)).toBe(4);
    expect(outlineThicknessPx(720)).toBeCloseTo(1.3333, 3);
  });

  it('never drops below 1 px', () => {
    expect(outlineThicknessPx(270)).toBe(1);
    expect(outlineThicknessPx(1)).toBe(1);
  });

  it('falls back to the reference width for invalid heights', () => {
    expect(outlineThicknessPx(0)).toBe(2);
    expect(outlineThicknessPx(-5)).toBe(2);
    expect(outlineThicknessPx(Number.NaN)).toBe(2);
  });

  it('honours a custom reference', () => {
    expect(outlineThicknessPx(2000, 3, 1000)).toBe(6);
  });
});

describe('clampPixelRatio', () => {
  it('keeps ratios at or below the cap', () => {
    expect(clampPixelRatio(1)).toBe(1);
    expect(clampPixelRatio(1.25)).toBe(1.25);
    expect(clampPixelRatio(0.75)).toBe(0.75);
  });

  it('caps high DPI screens', () => {
    expect(clampPixelRatio(2)).toBe(DEFAULT_MAX_PIXEL_RATIO);
    expect(clampPixelRatio(3, 2)).toBe(2);
  });

  it('falls back to 1 for invalid ratios', () => {
    expect(clampPixelRatio(0)).toBe(1);
    expect(clampPixelRatio(-1)).toBe(1);
    expect(clampPixelRatio(Number.NaN)).toBe(1);
    expect(clampPixelRatio(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('ignores an invalid cap', () => {
    expect(clampPixelRatio(2, 0)).toBe(DEFAULT_MAX_PIXEL_RATIO);
  });
});

describe('default post settings', () => {
  it('only lets HDR values bloom', () => {
    expect(DEFAULT_POST_SETTINGS.bloom.luminanceThreshold).toBeGreaterThanOrEqual(1);
  });

  it('grades toward palette tokens', () => {
    expect(PALETTE_TOKENS).toContain(DEFAULT_POST_SETTINGS.colorGrade.shadowTint);
    expect(PALETTE_TOKENS).toContain(DEFAULT_POST_SETTINGS.colorGrade.highlightTint);
  });

  it('fades outlines over a valid range', () => {
    const { fadeStart, fadeEnd } = DEFAULT_POST_SETTINGS.outline;
    expect(fadeStart).toBeGreaterThan(0);
    expect(fadeEnd).toBeGreaterThan(fadeStart);
  });
});
