// Pure: where Answer_Wisp signs sit in the shared sign atlas and how one sign is drawn
// (design 5.2 Answer Wisps, requirements 6.2, 6.4 and 6.6).
// The atlas is one 2048 x 1024 canvas, made once at start up and redrawn only when a question is
// presented. Each sign uses one 512 x 256 slot. This module holds the numbers: slot rectangles, the
// per instance UV offset and scale, the default and high contrast styles, the marker shapes and where
// the marker and the text lines go. The canvas calls live in `entities/Wisps.ts`.
// No DOM, no three.js.
import type { AnswerMarker, PaletteName } from '@hlk/kit';
import {
  SIGN_CAP_HEIGHT_RATIO,
  SIGN_MARKER_GAP_PX,
  SIGN_PAD_X_PX,
  SIGN_SLOT_HEIGHT_PX,
  SIGN_SLOT_WIDTH_PX,
  type SignLayout,
} from './signLayout';

/** The shared atlas canvas. */
export const SIGN_ATLAS_WIDTH_PX = 2048;
export const SIGN_ATLAS_HEIGHT_PX = 1024;
/** Slots per row: 2048 / 512. */
export const SIGN_ATLAS_COLUMNS = SIGN_ATLAS_WIDTH_PX / SIGN_SLOT_WIDTH_PX;
/**
 * Sign slots in use, filled row by row: two rows of four (the instanced sign mesh has 8 instances).
 * The rows below them stay free for later sign users.
 */
export const SIGN_SLOTS = 8;
/**
 * Every slot the atlas canvas holds: four rows of four. A sign user that needs more than `SIGN_SLOTS` labels
 * (the match spirits: up to 16) passes this as the slot limit of its own atlas.
 */
export const SIGN_ATLAS_SLOTS = SIGN_ATLAS_COLUMNS * (SIGN_ATLAS_HEIGHT_PX / SIGN_SLOT_HEIGHT_PX);

/** Border width of the default sign and of the high contrast sign (requirement 6.4: at least twice). */
export const SIGN_BORDER_PX = 6;
export const SIGN_BORDER_HIGH_CONTRAST_PX = 14;
/** Ink outline round the shape marker, default and high contrast. */
export const SIGN_MARKER_OUTLINE_PX = 4;
export const SIGN_MARKER_OUTLINE_HIGH_CONTRAST_PX = 8;

/** A rectangle in atlas pixels, from the top left corner of the canvas. */
export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The part of the atlas texture one sign instance reads: `uv * scale + offset` (texture v points up). */
export interface SignUv {
  offsetU: number;
  offsetV: number;
  scaleU: number;
  scaleV: number;
}

/** Palette tokens and line widths of one sign style. */
export interface SignStyle {
  readonly background: PaletteName;
  readonly text: PaletteName;
  readonly border: PaletteName;
  readonly borderPx: number;
  readonly markerFill: PaletteName;
  readonly markerOutline: PaletteName;
  readonly markerOutlinePx: number;
}

/** Default: parchment bone, ink text, a 6 px ink border, a pumpkin marker with a thin ink outline. */
export const DEFAULT_SIGN_STYLE: SignStyle = {
  background: 'bone',
  text: 'ink',
  border: 'ink',
  borderPx: SIGN_BORDER_PX,
  markerFill: 'pumpkin',
  markerOutline: 'ink',
  markerOutlinePx: SIGN_MARKER_OUTLINE_PX,
};

/** "High contrast answer signs": bone, ink text, a 14 px ink border and a thicker marker outline. */
export const HIGH_CONTRAST_SIGN_STYLE: SignStyle = {
  background: 'bone',
  text: 'ink',
  border: 'ink',
  borderPx: SIGN_BORDER_HIGH_CONTRAST_PX,
  markerFill: 'pumpkin',
  markerOutline: 'ink',
  markerOutlinePx: SIGN_MARKER_OUTLINE_HIGH_CONTRAST_PX,
};

export function signStyle(highContrast: boolean): SignStyle {
  return highContrast ? HIGH_CONTRAST_SIGN_STYLE : DEFAULT_SIGN_STYLE;
}

function checkSlot(slot: number, limit: number): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= limit) {
    throw new RangeError('Sign slot must be an integer from 0 to ' + String(limit - 1) + '.');
  }
}

/**
 * The 512 x 256 rectangle of `slot` (0 to 7) in the atlas. Throws for any other slot. `limit` (default
 * `SIGN_SLOTS`, at most `SIGN_ATLAS_SLOTS`) is the number of slots the caller's atlas uses.
 */
export function signSlotRect(slot: number, limit: number = SIGN_SLOTS): PixelRect {
  checkSlot(slot, Math.min(limit, SIGN_ATLAS_SLOTS));
  const column = slot % SIGN_ATLAS_COLUMNS;
  const row = Math.floor(slot / SIGN_ATLAS_COLUMNS);
  return {
    x: column * SIGN_SLOT_WIDTH_PX,
    y: row * SIGN_SLOT_HEIGHT_PX,
    width: SIGN_SLOT_WIDTH_PX,
    height: SIGN_SLOT_HEIGHT_PX,
  };
}

/**
 * Writes the UV offset and scale that make a unit quad show the `widthPx` x `heightPx` part of `slot`
 * (from the slot's top left corner, where the sign is drawn). The texture is uploaded with flipY, so
 * canvas row 0 is v = 1. The rectangle is inset by half a texel on every side, so linear filtering
 * never reads a neighbouring slot.
 */
export function signSlotUv(slot: number, widthPx: number, heightPx: number, out: SignUv, limit: number = SIGN_SLOTS): SignUv {
  const rect = signSlotRect(slot, limit);
  const w = widthPx > 1 ? (widthPx < rect.width ? widthPx : rect.width) : 1;
  const h = heightPx > 1 ? (heightPx < rect.height ? heightPx : rect.height) : 1;
  out.offsetU = (rect.x + 0.5) / SIGN_ATLAS_WIDTH_PX;
  out.scaleU = (w - 1) / SIGN_ATLAS_WIDTH_PX;
  out.offsetV = 1 - (rect.y + h - 0.5) / SIGN_ATLAS_HEIGHT_PX;
  out.scaleV = (h - 1) / SIGN_ATLAS_HEIGHT_PX;
  return out;
}

/**
 * Corners of the shape marker inside a `size` x `size` box centered on (cx, cy), as flat x, y pairs
 * in canvas pixels (y down). A circle has no corners: it is drawn as an arc of `markerCircleRadius`.
 * The square is a little smaller than the box, so all four shapes look about the same size.
 */
export function markerPolygon(marker: AnswerMarker, cx: number, cy: number, size: number): readonly number[] {
  const h = size / 2;
  switch (marker) {
    case 'circle':
      return [];
    case 'square': {
      const s = h * 0.82;
      return [cx - s, cy - s, cx + s, cy - s, cx + s, cy + s, cx - s, cy + s];
    }
    case 'triangle':
      return [cx, cy - h, cx + h, cy + h * 0.85, cx - h, cy + h * 0.85];
    case 'diamond':
      return [cx, cy - h, cx + h, cy, cx, cy + h, cx - h, cy];
  }
}

/** Radius of the circle marker in a `size` box. */
export function markerCircleRadius(size: number): number {
  return (size / 2) * 0.9;
}

/** Where the marker and the text lines of one sign go, in pixels from the slot's top left corner. */
export interface SignPlacement {
  readonly markerCx: number;
  readonly markerCy: number;
  /** Left edge of every text line (`textAlign` left). */
  readonly textX: number;
  /** Alphabetic baseline of each line, top to bottom. */
  readonly baselines: readonly number[];
}

/**
 * Places the marker at the left padding, vertically centered, and the text lines after it. The
 * block from the first line's cap top to the last baseline is centered in the sign height, using
 * the same cap height ratio as the layout.
 */
export function signPlacement(layout: SignLayout): SignPlacement {
  const cap = layout.fontPx * SIGN_CAP_HEIGHT_RATIO;
  const lineCount = layout.lines.length;
  const block = cap + (lineCount - 1) * layout.lineHeightPx;
  const first = (layout.heightPx - block) / 2 + cap;
  const baselines: number[] = [];
  for (let i = 0; i < lineCount; i++) baselines.push(first + i * layout.lineHeightPx);
  return {
    markerCx: SIGN_PAD_X_PX + layout.markerPx / 2,
    markerCy: layout.heightPx / 2,
    textX: SIGN_PAD_X_PX + layout.markerPx + SIGN_MARKER_GAP_PX,
    baselines,
  };
}
