import { Color, type ColorRepresentation } from 'three';

/**
 * The only colors allowed in Hollowmere (see art-style.md).
 * Hex values are sRGB, the same as CSS.
 */
export const PALETTE = {
  'night-deep': '#1E1430',
  'night-purple': '#3B2558',
  'dusk-plum': '#6B3E6E',
  pumpkin: '#F28C28',
  candle: '#FFD27A',
  bone: '#EDE3CF',
  moonlight: '#DCD4F2',
  slime: '#8BD448',
  'blood-candy': '#D9344A',
  ink: '#141014',
} as const;

export type PaletteToken = keyof typeof PALETTE;

export const PALETTE_TOKENS = Object.keys(PALETTE) as readonly PaletteToken[];

/** Tokens reserved for light colors. Materials never snap to them. */
export const LIGHT_ONLY_TOKENS: readonly PaletteToken[] = ['moonlight'];

/** Tokens a surface (material color) may use. */
export const SURFACE_TOKENS: readonly PaletteToken[] = PALETTE_TOKENS.filter(
  (token) => !LIGHT_ONLY_TOKENS.includes(token),
);

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: number): Rgb {
  return { r: (hex >> 16) & 0xff, g: (hex >> 8) & 0xff, b: hex & 0xff };
}

const TOKEN_RGB: readonly (readonly [PaletteToken, Rgb])[] = SURFACE_TOKENS.map(
  (token) => [token, hexToRgb(paletteHex(token))] as const,
);

/** The sRGB hex number for a token, for example 0xf28c28 for pumpkin. */
export function paletteHex(token: PaletteToken): number {
  return Number.parseInt(PALETTE[token].slice(1), 16);
}

/** A new three.js Color for a token (converted into the linear working space). */
export function paletteColor(token: PaletteToken): Color {
  return new Color(PALETTE[token]);
}

/**
 * Squared "redmean" distance between two sRGB colors. A cheap approximation of
 * perceived difference that beats plain RGB distance for picking a nearest color.
 */
function colorDistanceSq(a: Rgb, b: Rgb): number {
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
}

/**
 * The surface palette token closest to a color (light only tokens are skipped).
 * Accepts a three.js Color (read as sRGB), a hex number, or a CSS color string.
 * Ties go to the earlier token.
 */
export function nearestToken(color: Color | ColorRepresentation): PaletteToken {
  const hex = color instanceof Color ? color.getHex() : new Color(color).getHex();
  const target = hexToRgb(hex);
  let best: PaletteToken = 'ink';
  let bestDistance = Infinity;
  for (const [token, rgb] of TOKEN_RGB) {
    const distance = colorDistanceSq(target, rgb);
    if (distance < bestDistance) {
      best = token;
      bestDistance = distance;
    }
  }
  return best;
}
