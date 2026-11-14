import { Color, type ColorRepresentation } from 'three';

/**
 * The only colors allowed in Hollowmere ("Moonlit blue and pumpkin", see art-style.md).
 * The scene is cool blue and teal; only pumpkin, candle and slime are warm or bright.
 * Hex values are sRGB, the same as CSS.
 */
export const PALETTE = {
  'ink-night': '#0B1424',
  'night-navy': '#142640',
  'dusk-teal': '#1F4A5C',
  'stone-blue': '#4A5A6E',
  mist: '#9FB3C8',
  moonlight: '#DCE8F5',
  bone: '#EDE3CF',
  pumpkin: '#F28C28',
  candle: '#FFD27A',
  slime: '#8BD448',
  'blood-candy': '#D9344A',
  ink: '#0E0F14',
} as const;

export type PaletteToken = keyof typeof PALETTE;

export const PALETTE_TOKENS = Object.keys(PALETTE) as readonly PaletteToken[];

/**
 * Time of day colors (art-style.md, Time of day). For the sky dome and lights only,
 * never a surface, so materials never snap to them.
 */
export const SKY_PALETTE = {
  'dawn-sky': '#3A6EA5',
  'dawn-horizon': '#F2A65A',
  sun: '#FFE3A3',
  'day-sky': '#7FB8E6',
} as const;

export type SkyToken = keyof typeof SKY_PALETTE;

export const SKY_TOKENS = Object.keys(SKY_PALETTE) as readonly SkyToken[];

/** Any named color: a palette token or a time of day sky token. */
export type ColorToken = PaletteToken | SkyToken;

const ALL_COLORS: Readonly<Record<ColorToken, string>> = { ...PALETTE, ...SKY_PALETTE };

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
export function paletteHex(token: ColorToken): number {
  return Number.parseInt(ALL_COLORS[token].slice(1), 16);
}

/** A new three.js Color for a token (converted into the linear working space). */
export function paletteColor(token: ColorToken): Color {
  return new Color(ALL_COLORS[token]);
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
