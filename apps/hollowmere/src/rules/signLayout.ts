// Pure: Answer_Wisp sign layout (design 3.14, requirements 6.2 and 6.3).
// Fits option text into one 512 x 256 atlas slot and sizes the sign in the world so the text is
// always at least SIGN_MIN_TEXT_METERS tall. The text measure is injected, so this runs without a canvas.
// No DOM, no three.js. Called when a question is presented, never per frame.
import { answerMarker, type AnswerMarker } from '@hlk/kit';

/**
 * Smallest cap height of sign text in meters: 24 px at 6 m, 1080p, 70 degree vertical field of view
 * needs 0.187 m (requirement 6.3). See `minTextHeightMeters`.
 */
export const SIGN_MIN_TEXT_METERS = 0.19;
/** Cap height the layout aims for. A little above the minimum, so rounding never drops below it. */
export const SIGN_TEXT_METERS = 0.2;

/** One sign slot of the shared atlas (2048 x 1024, 2 x 4 grid of slots). */
export const SIGN_SLOT_WIDTH_PX = 512;
export const SIGN_SLOT_HEIGHT_PX = 256;

/** Font size tried first. Two lines of it fit the slot height. */
export const SIGN_FONT_PX = 96;
/** Smallest font size. Text still too wide at this size is squeezed sideways by the drawer, never shrunk. */
export const SIGN_MIN_FONT_PX = 64;
/** How much the font size drops per fitting step. */
export const SIGN_FONT_STEP_PX = 8;
/** Line height as a multiple of the font size. */
export const SIGN_LINE_HEIGHT = 1.15;
/**
 * Cap height as a share of the font size, measured for "Special Elite" in Chrome (canvas
 * `actualBoundingBoxAscent` of "H" and "E" at 100 px: 69 px). The fallback "Courier New" measures
 * 0.58, so without the web font the text is about 16 percent smaller than `textHeightMeters`.
 */
export const SIGN_CAP_HEIGHT_RATIO = 0.69;
/** Inner padding of the sign, left and right, then top and bottom. Wider than the 14 px high contrast border. */
export const SIGN_PAD_X_PX = 24;
export const SIGN_PAD_Y_PX = 16;
/** Shape marker size as a multiple of the font size, and the gap between the marker and the text. */
export const SIGN_MARKER_RATIO = 0.75;
export const SIGN_MARKER_GAP_PX = 16;

/** Width in pixels of `text` drawn at font size `sizePx` (a canvas `measureText` in the app). */
export type MeasureText = (text: string, sizePx: number) => number;

export interface SignLayout {
  /** One or two lines. Two lines are the text split at one space, so `lines.join(' ')` is the text unchanged. */
  readonly lines: readonly string[];
  /** Font size in slot pixels. */
  readonly fontPx: number;
  /** Distance between line baselines in slot pixels. */
  readonly lineHeightPx: number;
  /** Shape marker size in slot pixels (drawn at the left, vertically centered). */
  readonly markerPx: number;
  /** Widest a text line may be drawn (the `maxWidth` of `fillText`). */
  readonly textMaxWidthPx: number;
  /** True when a line is wider than `textMaxWidthPx` even at `SIGN_MIN_FONT_PX` and is squeezed sideways. */
  readonly squeezed: boolean;
  /** Part of the slot the sign uses, from its top left corner. */
  readonly widthPx: number;
  readonly heightPx: number;
  /** World size of one slot pixel. */
  readonly metersPerPx: number;
  /** World size of the sign quad. */
  readonly widthMeters: number;
  readonly heightMeters: number;
  /** Cap height of the text in the world. Never below `SIGN_MIN_TEXT_METERS`. */
  readonly textHeightMeters: number;
}

/** What one Answer_Wisp sign shows (requirement 6.2). */
export interface SignContent {
  readonly marker: AnswerMarker;
  readonly text: string;
  readonly layout: SignLayout;
}

/**
 * World height an object needs to cover `pixels` screen pixels at `distance` meters, with a vertical
 * field of view of `fovDeg` degrees and a screen `screenHeight` pixels tall.
 * 24 px at 6 m, 70 degrees, 1080 px gives 0.187 m.
 */
export function minTextHeightMeters(pixels: number, distance: number, fovDeg: number, screenHeight: number): number {
  const viewHeight = 2 * distance * Math.tan((fovDeg * Math.PI) / 360);
  return (pixels * viewHeight) / screenHeight;
}

function markerPxFor(fontPx: number): number {
  return Math.round(fontPx * SIGN_MARKER_RATIO);
}

function textAreaWidth(fontPx: number): number {
  return SIGN_SLOT_WIDTH_PX - 2 * SIGN_PAD_X_PX - markerPxFor(fontPx) - SIGN_MARKER_GAP_PX;
}

function fits(width: number, area: number): boolean {
  return width >= 0 && width <= area; // false for NaN
}

/** True when width `a` beats width `b`. A number always beats NaN. */
function narrower(a: number, b: number): boolean {
  return a < b || (Number.isNaN(b) && !Number.isNaN(a));
}

interface Split {
  readonly first: string;
  readonly second: string;
  readonly width: number;
}

/** The split at one space with the narrowest wider line. Null when the text has no usable space. */
function bestSplit(text: string, measure: MeasureText, fontPx: number): Split | null {
  let best: Split | null = null;
  for (let i = text.indexOf(' '); i !== -1; i = text.indexOf(' ', i + 1)) {
    const first = text.slice(0, i);
    const second = text.slice(i + 1);
    if (first.trim() === '' || second.trim() === '') continue;
    const width = Math.max(measure(first, fontPx), measure(second, fontPx)); // NaN on either side stays NaN
    if (best === null || narrower(width, best.width)) best = { first, second, width };
  }
  return best;
}

function layoutOf(lines: readonly string[], fontPx: number, lineWidth: number, squeezed: boolean): SignLayout {
  const markerPx = markerPxFor(fontPx);
  const area = textAreaWidth(fontPx);
  const lineHeightPx = fontPx * SIGN_LINE_HEIGHT;
  const textWidth = fits(lineWidth, area) ? lineWidth : area;
  const widthPx = Math.min(SIGN_SLOT_WIDTH_PX, 2 * SIGN_PAD_X_PX + markerPx + SIGN_MARKER_GAP_PX + textWidth);
  const heightPx = Math.min(SIGN_SLOT_HEIGHT_PX, 2 * SIGN_PAD_Y_PX + lines.length * lineHeightPx);
  const capPx = fontPx * SIGN_CAP_HEIGHT_RATIO;
  const metersPerPx = SIGN_TEXT_METERS / capPx;
  return {
    lines,
    fontPx,
    lineHeightPx,
    markerPx,
    textMaxWidthPx: area,
    squeezed,
    widthPx,
    heightPx,
    metersPerPx,
    widthMeters: widthPx * metersPerPx,
    heightMeters: heightPx * metersPerPx,
    textHeightMeters: Math.max(SIGN_MIN_TEXT_METERS, capPx * metersPerPx),
  };
}

/**
 * Lays out option text on one sign. At each font size from `SIGN_FONT_PX` down to `SIGN_MIN_FONT_PX` it tries
 * one line, then (with `maxLines` 2) two lines split at a space. A smaller font makes the sign larger in the
 * world, so the text height in meters never changes and never drops below `SIGN_MIN_TEXT_METERS`.
 * Text that fits nowhere uses the smallest font and is marked `squeezed`.
 */
export function fitSign(text: string, measure: MeasureText, maxLines: 1 | 2 = 2): SignLayout {
  for (let fontPx = SIGN_FONT_PX; fontPx >= SIGN_MIN_FONT_PX; fontPx -= SIGN_FONT_STEP_PX) {
    const area = textAreaWidth(fontPx);
    const single = measure(text, fontPx);
    if (fits(single, area)) return layoutOf([text], fontPx, single, false);
    if (maxLines === 2) {
      const split = bestSplit(text, measure, fontPx);
      if (split !== null && fits(split.width, area)) {
        return layoutOf([split.first, split.second], fontPx, split.width, false);
      }
    }
  }
  const single = measure(text, SIGN_MIN_FONT_PX);
  const split = maxLines === 2 ? bestSplit(text, measure, SIGN_MIN_FONT_PX) : null;
  if (split !== null && narrower(split.width, single)) {
    return layoutOf([split.first, split.second], SIGN_MIN_FONT_PX, split.width, true);
  }
  return layoutOf([text], SIGN_MIN_FONT_PX, single, true);
}

/** Sign content for option `optionIndex`: the kit shape marker and the option text unchanged (requirement 6.2). */
export function signContent(optionIndex: number, text: string, measure: MeasureText): SignContent {
  return { marker: answerMarker(optionIndex), text, layout: fitSign(text, measure) };
}
