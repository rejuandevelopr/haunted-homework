import { ToneMappingMode } from 'postprocessing';
import type { PaletteToken } from './palette';

/**
 * Post effect order from design.md: outline, bloom, color grade, vignette, tone mapping.
 * All five run merged in one fullscreen EffectPass, in this order.
 */
export const POST_EFFECT_ORDER = ['outline', 'bloom', 'colorGrade', 'vignette', 'toneMapping'] as const;

export type PostEffectKey = (typeof POST_EFFECT_ORDER)[number];

/** Outlines are 2 px wide at 1080p (art-style.md) and scale with the buffer height. */
export const OUTLINE_REFERENCE_PX = 2;
export const OUTLINE_REFERENCE_HEIGHT = 1080;

/**
 * Default pixel ratio cap. 1.5 renders a 1080p laptop at 150 % Windows scaling at its
 * native 1920 x 1080, while keeping HiDPI screens from rendering 4x the pixels.
 */
export const DEFAULT_MAX_PIXEL_RATIO = 1.5;

export interface OutlineSettings {
  /** Line width in pixels at the reference height. */
  thicknessPx: number;
  referenceHeight: number;
  /** Relative jump in inverse depth that counts as an edge (silhouettes, steps). */
  depthThreshold: number;
  /** 1 - dot(n1, n2) that counts as a crease. 0.4 is roughly a 53 degree bend. */
  normalThreshold: number;
  /** View distance in meters where outlines start fading, so fog can swallow far buildings. */
  fadeStart: number;
  /** View distance in meters where outlines are gone. */
  fadeEnd: number;
}

export interface BloomSettings {
  /** Linear luminance above which pixels glow. Above 1 so only emissives and lights bloom. */
  luminanceThreshold: number;
  luminanceSmoothing: number;
  intensity: number;
  radius: number;
}

export interface ColorGradeSettings {
  /** Palette token that dark tones lean toward. */
  shadowTint: PaletteToken;
  /** Palette token that bright tones lean toward. */
  highlightTint: PaletteToken;
  /** 0 = no grade, 1 = full tint. */
  strength: number;
}

export interface VignetteSettings {
  offset: number;
  darkness: number;
}

export interface ToneMappingSettings {
  mode: ToneMappingMode;
}

export interface PostSettings {
  outline: OutlineSettings;
  bloom: BloomSettings;
  colorGrade: ColorGradeSettings;
  vignette: VignetteSettings;
  toneMapping: ToneMappingSettings;
}

export const DEFAULT_POST_SETTINGS: Readonly<PostSettings> = {
  outline: {
    thicknessPx: OUTLINE_REFERENCE_PX,
    referenceHeight: OUTLINE_REFERENCE_HEIGHT,
    depthThreshold: 0.05,
    normalThreshold: 0.4,
    fadeStart: 30,
    fadeEnd: 70,
  },
  bloom: {
    luminanceThreshold: 1,
    luminanceSmoothing: 0.05,
    intensity: 1.2,
    radius: 0.65,
  },
  colorGrade: {
    shadowTint: 'night-purple',
    highlightTint: 'candle',
    strength: 0.15,
  },
  vignette: {
    offset: 0.3,
    darkness: 0.55,
  },
  toneMapping: {
    // Neutral keeps base colors close to the palette and only rolls off highlights.
    // ACES and AgX shift hues, which would pull colors off the palette.
    mode: ToneMappingMode.NEUTRAL,
  },
};

/**
 * Outline width in pixels for a drawing buffer height. Scales linearly with the
 * height and never drops below 1 px so lines survive small windows.
 */
export function outlineThicknessPx(
  bufferHeight: number,
  referencePx: number = OUTLINE_REFERENCE_PX,
  referenceHeight: number = OUTLINE_REFERENCE_HEIGHT,
): number {
  if (!Number.isFinite(bufferHeight) || bufferHeight <= 0) return Math.max(1, referencePx);
  return Math.max(1, (bufferHeight / referenceHeight) * referencePx);
}

/**
 * The pixel ratio to render at. Caps high DPI screens, never upscales past the
 * device ratio, and falls back to 1 for missing or invalid values.
 */
export function clampPixelRatio(devicePixelRatio: number, max: number = DEFAULT_MAX_PIXEL_RATIO): number {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const cap = Number.isFinite(max) && max > 0 ? max : DEFAULT_MAX_PIXEL_RATIO;
  return Math.min(ratio, cap);
}
