import { DataTexture, Euler, LinearFilter, LinearMipmapLinearFilter, Matrix4, Quaternion, RGBAFormat, Vector3 } from 'three';
import { paletteColor } from '../render/palette';
import type { KitKey } from './kitRegistry';
import { entryMatrix, type PlacedEntry, type Vec3 } from './layout';

/**
 * Windows of the house facades (docs/concept/street.jpg): every window module gets
 * a pane behind its opening. About `LIT_WINDOW_SHARE` of them (picked by position,
 * the same on every load) are candlelit: a candle stands on the sill and the pane
 * glows warm around it in hard toon bands, brightest just above the flame and dark
 * toward the top, so the window bars stand out against it. The rest are dark glass.
 *
 * Candles are derived from the window entries of a layout, so any layout that places
 * window kits gets them. They are emissive only (no point lights, no ground pools):
 * the warm light stays inside the window and the walls stay cool.
 */

/**
 * Window openings that can hold a candlelit pane (model space, scale 1). The pane
 * sits just behind the facade (+X is the street side) and a little larger than the
 * opening, so the frame overlaps its edges.
 */
export interface WindowOpening {
  readonly center: Vec3;
  readonly halfY: number;
  readonly halfZ: number;
  /** -1 if the module's street side is its -X face (the layout turns it around), so the pane faces -X. */
  readonly facing?: 1 | -1;
  /**
   * Where a sill candle stands (model space, scale 1): the middle of the sill, in
   * front of the glass and its bars. Openings without one get a lit pane but no candle.
   */
  readonly sill?: Vec3;
}

export const WINDOW_OPENINGS: Partial<Readonly<Record<KitKey, WindowOpening>>> = {
  wall_wood_shutters: { center: [0.435, 0.5, 0], halfY: 0.21, halfZ: 0.16 },
  // This module closes its opening with a back panel at x 0.475, so the pane sits just in front of it.
  wall_wood_window: { center: [0.485, 0.5, 0], halfY: 0.21, halfZ: 0.09 },
  // Paned window: the pane sits behind the window bars (x 0.44 to 0.46), inside the reveal.
  // The sill board tops out at y 0.25; the candle stands on it between the bars and the face (x 0.5).
  wall_timber_window: { center: [0.43, 0.5, 0], halfY: 0.305, halfZ: 0.205, sill: [0.475, 0.25, 0] },
  // Shutters and glass are on the module's -X face: just in front of the glass (x 0.39).
  // Window bars in front of it (x 0.38) come from facadeDetails.ts; the candle stands on
  // the sill in front of them, between the open shutters.
  wall_timber_shutters: { center: [0.386, 0.5, 0], halfY: 0.2, halfZ: 0.23, facing: -1, sill: [0.355, 0.3, 0] },
};

/** Share of windows with a candle behind them. The rest stay dark. */
export const LIT_WINDOW_SHARE = 0.45;

/** Deterministic 0..1 hash of a position, so the same windows are lit on every load. */
function positionHash(pos: Vec3, n = 0): number {
  const s = Math.sin(pos[0] * 12.9898 + pos[1] * 78.233 + pos[2] * 37.719 + n * 19.19) * 43758.5453;
  return s - Math.floor(s);
}

/** True for the window entries that get a candlelit pane. */
export function isWindowLit(entry: PlacedEntry): boolean {
  return WINDOW_OPENINGS[entry.kit] !== undefined && positionHash(entry.pos) < LIT_WINDOW_SHARE;
}

/**
 * How far a sill candle stands off the sill middle, as a share of the opening's half
 * width, so it never hides behind the middle window bar.
 */
export const CANDLE_OFFSET = 0.4;

/** Which side of the sill middle (model z sign) a window's candle stands on, picked by position. */
export function candleSide(entry: PlacedEntry): -1 | 1 {
  return positionHash(entry.pos, 1) < 0.5 ? -1 : 1;
}

/**
 * Which side of the pane (in its u, see `windowGlowAt`) the glow centers on, so it
 * rises from the candle. The pane's u runs toward model -Z, or +Z on panes turned
 * round (`facing` -1).
 */
export function paneGlowSide(entry: PlacedEntry): -1 | 1 {
  const facing = WINDOW_OPENINGS[entry.kit]?.facing ?? 1;
  return candleSide(entry) * facing === 1 ? -1 : 1;
}

const _wall = new Matrix4();

/**
 * World matrices of the lit (or the dark) panes: a unit plane facing +X, scaled to the
 * opening. With `glowSide`, only the lit panes whose glow centers on that side.
 */
export function windowPaneMatrices(entries: readonly PlacedEntry[], lit: boolean, glowSide?: -1 | 1): Matrix4[] {
  const out: Matrix4[] = [];
  const local = new Matrix4();
  const turn = new Matrix4().makeRotationY(Math.PI);
  for (const entry of entries) {
    const opening = WINDOW_OPENINGS[entry.kit];
    if (!opening || isWindowLit(entry) !== lit) continue;
    if (glowSide !== undefined && paneGlowSide(entry) !== glowSide) continue;
    local.makeScale(1, opening.halfY * 2, opening.halfZ * 2);
    if (opening.facing === -1) local.premultiply(turn);
    local.setPosition(...opening.center);
    out.push(new Matrix4().multiplyMatrices(entryMatrix(entry, _wall), local));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pane glow
// ---------------------------------------------------------------------------

/**
 * Emissive strength of a lit pane's brightest band. Its `pumpkin` stays under the bloom
 * threshold, so the candle flame (SceneBuilder `CANDLE_FLAME_GLOW`) is the brightest
 * point of the window and the only part that blooms.
 */
export const WINDOW_GLOW = 1.2;

export type WindowGlowToken = 'candle' | 'pumpkin';

export interface WindowGlowBand {
  /** Distance from the candle in pane units (1 = the side edge level with the sill, see `windowGlowAt`). */
  readonly reach: number;
  /** Share of `WINDOW_GLOW`. */
  readonly level: number;
  readonly token: WindowGlowToken;
}

/**
 * Glow bands of a lit pane, from the candle outward: `pumpkin` bands fading toward the
 * top (docs/concept/street.jpg). Past the last band the pane keeps `WINDOW_GLOW_REST`.
 * Hard steps, like the toon ramp, so the glow reads as painted bands, not a gradient,
 * and the window bars stand out against it. The bands stay under the bloom threshold
 * and out of the `candle` color, so the pale wax and the bright flame read against them.
 */
export const WINDOW_GLOW_BANDS: readonly WindowGlowBand[] = [
  { reach: 0.4, level: 1, token: 'pumpkin' },
  { reach: 0.75, level: 0.5, token: 'pumpkin' },
  { reach: 1.1, level: 0.22, token: 'pumpkin' },
];
/** Glow of the pane far from the candle (its top corners): a faint warmth over the dark glass. */
export const WINDOW_GLOW_REST: WindowGlowBand = { reach: Infinity, level: 0.06, token: 'pumpkin' };
/** Pane height (in v) that counts as one unit of reach: the bands are taller than wide, like a flame's glow. */
const GLOW_REACH_V = 0.8;

/** Pane u of the candle on a pane whose glow side is `glowSide` (`paneGlowSide`). */
export function glowCenterU(glowSide: -1 | 1): number {
  // The pane spans the opening's full width (2 half widths), the candle stands CANDLE_OFFSET half widths off the middle.
  return 0.5 + (glowSide * CANDLE_OFFSET) / 2;
}

/**
 * The glow band at pane uv (u across, v up from the sill), for a candle standing on the
 * sill at u `centerU` (v 0).
 */
export function windowGlowAt(u: number, v: number, centerU = 0.5): WindowGlowBand {
  const reach = Math.hypot((u - centerU) / 0.5, Math.max(v, 0) / GLOW_REACH_V);
  for (const band of WINDOW_GLOW_BANDS) if (reach <= band.reach) return band;
  return WINDOW_GLOW_REST;
}

/** Texture size of the pane glow map (square, power of two for mipmaps). */
export const WINDOW_GLOW_SIZE = 128;

/**
 * Emissive map texel (linear rgb, 0..1) of a glow band, for a material whose emissive
 * color is `candle`: three multiplies the two, so the result is the band's token at
 * its level (a `pumpkin` texel holds pumpkin / candle per channel).
 */
export function windowGlowTexel(band: WindowGlowBand): [number, number, number] {
  const base = paletteColor('candle');
  const color = paletteColor(band.token);
  return [(color.r / base.r) * band.level, (color.g / base.g) * band.level, (color.b / base.b) * band.level];
}

/**
 * The lit panes' emissive map: `windowGlowAt` per texel (linear, the material's emissive
 * color `candle` and strength `WINDOW_GLOW` scale it), glowing from the candle on
 * `glowSide`. Linear filtering smooths the band edges over about a texel (about 1.5 cm
 * on a window), so they stay crisp without visible stair steps.
 */
export function createWindowGlowTexture(glowSide: -1 | 1, size = WINDOW_GLOW_SIZE): DataTexture {
  const centerU = glowCenterU(glowSide);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const texel = windowGlowTexel(windowGlowAt((x + 0.5) / size, (y + 0.5) / size, centerU));
      const o = (y * size + x) * 4;
      data[o] = Math.round(texel[0] * 255);
      data[o + 1] = Math.round(texel[1] * 255);
      data[o + 2] = Math.round(texel[2] * 255);
      data[o + 3] = 255;
    }
  }
  // Row 0 is v 0 (DataTexture does not flip), so the candle end is the sill.
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.name = 'window-glow';
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// ---------------------------------------------------------------------------
// Sill candles
// ---------------------------------------------------------------------------

/**
 * Sill candle sizes in meters (world size, independent of the module scale): a short
 * pillar of wax and a flame on its wick, about the height of a hand.
 */
export const SILL_CANDLE = {
  radius: 0.05,
  minHeight: 0.16,
  maxHeight: 0.25,
  /** Gap between the wax top and the flame (the wick). */
  wick: 0.015,
  flameRadius: 0.032,
  flameHeight: 0.11,
} as const;

export interface SillCandle {
  /** World point on the sill where the candle stands. */
  readonly base: Vector3;
  /** Wax height in meters. */
  readonly height: number;
  /** World matrix of a unit cylinder (radius 1, height 1, centered): the wax. */
  readonly wax: Matrix4;
  /** World matrix of a unit sphere (radius 0.5, centered): the flame. */
  readonly flame: Matrix4;
}

const _quat = new Quaternion();
const _euler = new Euler();
const _pos = new Vector3();
const _size = new Vector3();

/**
 * A candle on the sill of every lit window with a sill, in layout order. The sill
 * point follows the wall (lean included); the candle stands upright, turned with the wall.
 */
export function windowCandles(entries: readonly PlacedEntry[]): SillCandle[] {
  const out: SillCandle[] = [];
  for (const entry of entries) {
    const opening = WINDOW_OPENINGS[entry.kit];
    if (!opening?.sill || !isWindowLit(entry)) continue;
    const [sx, sy, sz] = opening.sill;
    const along = candleSide(entry) * CANDLE_OFFSET * opening.halfZ;
    const base = new Vector3(sx, sy, sz + along).applyMatrix4(entryMatrix(entry, _wall));
    const { minHeight, maxHeight, radius, wick, flameRadius, flameHeight } = SILL_CANDLE;
    const height = minHeight + positionHash(entry.pos, 2) * (maxHeight - minHeight);
    _quat.setFromEuler(_euler.set(0, entry.rotY, 0));
    const wax = new Matrix4().compose(_pos.set(base.x, base.y + height / 2, base.z), _quat, _size.set(radius, height, radius));
    const flameY = base.y + height + wick + flameHeight / 2;
    const flame = new Matrix4().compose(
      _pos.set(base.x, flameY, base.z),
      _quat,
      _size.set(flameRadius * 2, flameHeight, flameRadius * 2),
    );
    out.push({ base, height, wax, flame });
  }
  return out;
}
