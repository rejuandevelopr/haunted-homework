import { ToneMappingMode } from 'postprocessing';
import type { PaletteToken } from './palette';

/**
 * Post effect order from design.md: outline, bloom, color grade, vignette, tone mapping.
 * All five run merged in one fullscreen EffectPass, in this order.
 */
export const POST_EFFECT_ORDER = ['outline', 'bloom', 'colorGrade', 'vignette', 'toneMapping'] as const;

export type PostEffectKey = (typeof POST_EFFECT_ORDER)[number];

/** Outlines are 3 px wide at 1080p and scale with the buffer height. */
export const OUTLINE_REFERENCE_PX = 3;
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
  /**
   * Relative jump in inverse depth that starts an edge (silhouettes, steps, and inner
   * overlaps where an object passes in front of itself). The line is full strength at 2x.
   */
  depthThreshold: number;
  /** 1 - dot(n1, n2) that starts a crease line (inner edges). The line is full strength at 1.5x. */
  normalThreshold: number;
  /** View distance in meters where outlines start fading, so fog can swallow far buildings. */
  fadeStart: number;
  /** View distance in meters where outlines are gone. */
  fadeEnd: number;
  /**
   * View distance in meters where small detail lines start fading, earlier than
   * `fadeStart`. Far away, cobblestone gaps and trim shrink to a pixel or two and
   * their lines flicker, while silhouettes stay stable. Over this range crease lines
   * (from normals) fade out and the depth threshold rises to `depthThresholdFar`.
   */
  detailFadeStart: number;
  /** View distance in meters where detail lines are gone. */
  detailFadeEnd: number;
  /**
   * Depth threshold past `detailFadeEnd`. High enough to drop small steps (a cobble's
   * 5 cm relief measures about 3 % at a grazing angle), low enough to keep roofs and
   * facades against the sky and each other (tens of percent).
   */
  depthThresholdFar: number;
  /**
   * View distance in meters where crease lines on the ground (cobblestones, curb tops)
   * start fading. Ground detail shrinks faster than walls: seen from eye height a
   * cobble row is foreshortened, so it is under 3 px deep past about 12 m and a 3 px
   * line would cover it. Walls keep their creases until `detailFadeStart`.
   */
  groundFadeStart: number;
  /** View distance in meters where ground crease lines are gone. */
  groundFadeEnd: number;
  /**
   * Depth threshold on the ground past `groundFadeEnd`. The joints between cobbles
   * are channels along the view: looking down one, the next row's stone face sits
   * about 0.37 m behind the stone tops beside it (under 4 % at 10 m), which drew
   * broken black dashes. A curb step (about 10 %) and a pumpkin against the street
   * (over 40 %) keep their lines.
   */
  groundDepthThreshold: number;
  /**
   * A crease counts as ground when one of its taps faces up at least this much
   * (dot of the normal with world up): stone tops and their bevels, not walls or roofs.
   */
  groundNormalMin: number;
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
    // A gap of g meters behind a surface at distance D measures about g / (D + g).
    // 0.05 needed a 10 % gap for a full line (1.1 m at 10 m), so close overlaps such
    // as the torus knot crossing itself could lose their line. 0.02 is full at 4 %
    // (0.42 m at 10 m) and still stays off curved surfaces (see inkEdge.test.ts).
    depthThreshold: 0.02,
    // 0.2 starts a crease at about 37 degrees and is full at about 46, so 45 degree
    // bevels on low poly props get a full line. 0.4 started at 53 degrees.
    normalThreshold: 0.2,
    // Silhouettes fade into the fog: about half the street length on, gone past the end house.
    fadeStart: 24,
    fadeEnd: 55,
    // At 1080p a 0.56 m cobblestone seen from eye height is about 8 px deep at 12 m and
    // 3 px at 22 m, where its side faces become sub pixel slivers.
    detailFadeStart: 10,
    detailFadeEnd: 22,
    // Seen from eye height at 20 to 30 m, a cobble's 5 cm relief hides 0.6 to 0.9 m of
    // the base behind it, which measures about 0.03. A facade 5 m in front of the
    // next one measures about 0.17 at 24 m and keeps a full line.
    depthThresholdFar: 0.08,
    // A 0.37 m cobble row seen from 1.6 m is about 7 px deep at 8 m and 3 px at 12 m.
    // Past about 5 m the gap between rows hides behind the nearer stone, so only the
    // joints inside each row kept a line and the rows broke up into dashes. Past the
    // fade, the mist rims and dark sides of the stones carry the pattern.
    groundFadeStart: 4,
    groundFadeEnd: 9,
    groundDepthThreshold: 0.06,
    // cos 37 degrees: stone tops and their 32 degree bevels count, walls and roofs do not.
    groundNormalMin: 0.8,
  },
  bloom: {
    luminanceThreshold: 1,
    luminanceSmoothing: 0.05,
    intensity: 1.2,
    radius: 0.65,
  },
  colorGrade: {
    shadowTint: 'night-navy',
    highlightTint: 'candle',
    strength: 0.15,
  },
  vignette: {
    offset: 0.3,
    darkness: 0.55,
  },
  toneMapping: {
    // Linear only applies exposure and clamps, so palette colors reach the screen
    // unchanged and HDR glow cores clip to a pale highlight under the bloom.
    // Not NEUTRAL: below 0.08 in the darkest channel it subtracts up to 0.04 from
    // every channel, which shifted dark colors toward saturated hues at night.
    // ACES and AgX shift hues, which would also pull colors off the palette.
    mode: ToneMappingMode.LINEAR,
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
