// Pure: the world parchment (design 5.10, requirement 6.5). A 1024 x 512 canvas shows the current
// prompt as plain text in ink on bone parchment, with rolled ends and a "REMATCH" tag on the top
// edge for a comeback (requirement 7.7). This module holds the numbers and fits the prompt into the
// text box; the canvas calls live in `entities/WorldScroll.ts`. The text measure is injected, so this
// runs without a canvas. Called when a question is presented, never per frame.
// No DOM, no three.js.
import { FONTS, type PaletteName } from '@hlk/kit';
import type { PixelRect } from './signAtlas';

/** The parchment canvas, made once. */
export const SCROLL_CANVAS_WIDTH_PX = 1024;
export const SCROLL_CANVAS_HEIGHT_PX = 512;
/** World size of the parchment plane, the same 2:1 shape as the canvas. */
export const SCROLL_WIDTH_METERS = 5.6;
export const SCROLL_HEIGHT_METERS = 2.8;

/**
 * The parchment sheet: the whole canvas, so the plane is opaque parchment edge to edge and the ink
 * edge pass outlines its silhouette.
 */
export const SCROLL_SHEET: PixelRect = { x: 0, y: 0, width: SCROLL_CANVAS_WIDTH_PX, height: SCROLL_CANVAS_HEIGHT_PX };
/** The two rolled ends at the left and right edges. */
export const SCROLL_ROLL_WIDTH_PX = 80;
export const SCROLL_ROLLS: readonly [PixelRect, PixelRect] = [
  { x: 0, y: 0, width: SCROLL_ROLL_WIDTH_PX, height: SCROLL_CANVAS_HEIGHT_PX },
  { x: SCROLL_CANVAS_WIDTH_PX - SCROLL_ROLL_WIDTH_PX, y: 0, width: SCROLL_ROLL_WIDTH_PX, height: SCROLL_CANVAS_HEIGHT_PX },
];
/** Where the prompt lines go: clear of the rolls and of the tag band at the top. */
export const SCROLL_TEXT_BOX: PixelRect = { x: 112, y: 104, width: 800, height: 352 };
/** The "REMATCH" tag, centered in the band along the top edge. */
export const SCROLL_TAG: PixelRect = { x: 392, y: 20, width: 240, height: 68 };
export const SCROLL_TAG_TEXT = 'REMATCH';
export const SCROLL_TAG_FONT_PX = 44;

/** Ink border width of the sheet, the rolls and the tag. */
export const SCROLL_BORDER_PX = 8;
/** Palette tokens: bone parchment with ink text (art-style.md), mist shaded rolls, a pumpkin tag. */
export const SCROLL_STYLE = {
  sheet: 'bone',
  roll: 'mist',
  border: 'ink',
  text: 'ink',
  tag: 'pumpkin',
  tagText: 'ink',
} as const satisfies Record<string, PaletteName>;

/** Font sizes tried for the prompt, largest first. */
export const SCROLL_FONT_MAX_PX = 112;
export const SCROLL_FONT_MIN_PX = 40;
export const SCROLL_FONT_STEP_PX = 4;
/** Line height as a multiple of the font size. */
export const SCROLL_LINE_HEIGHT = 1.12;
/** Cap height as a share of the font size, for vertical centering (bold condensed sans). */
export const SCROLL_CAP_HEIGHT_RATIO = 0.7;

/** The CSS font of the prompt: the bold condensed sans of the HUD scroll (art-style.md, HUD and UI). */
export function scrollFont(sizePx: number): string {
  return '800 ' + String(sizePx) + 'px "Barlow Condensed", ' + FONTS.numbers;
}

/** Width in pixels of `text` drawn at `sizePx` in the scroll font. */
export type MeasureScrollText = (text: string, sizePx: number) => number;

export interface ScrollTextLayout {
  /** The prompt in lines. `lines.join(' ')` is the prompt with its runs of white space made single spaces. */
  readonly lines: readonly string[];
  readonly fontPx: number;
  readonly lineHeightPx: number;
  /** Alphabetic baseline of each line in canvas pixels, centered in the text box. */
  readonly baselines: readonly number[];
  /** Center x of every line (`textAlign` center). */
  readonly centerX: number;
  /** Widest a line may be drawn (the `maxWidth` of `fillText`). */
  readonly maxWidthPx: number;
  /** True when the prompt fits nowhere and the last line or a long word is squeezed sideways. */
  readonly squeezed: boolean;
}

function fits(width: number, max: number): boolean {
  return width >= 0 && width <= max; // false for NaN
}

/**
 * Greedy word wrap at spaces. A word wider than `maxWidth` gets a line of its own (and is squeezed
 * when drawn). Never drops or changes a word.
 */
export function wrapWords(text: string, measure: MeasureScrollText, sizePx: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter((w) => w !== '');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line === '' ? word : line + ' ' + word;
    if (line === '' || fits(measure(candidate, sizePx), maxWidth)) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

function maxLines(fontPx: number): number {
  return Math.max(1, Math.floor(SCROLL_TEXT_BOX.height / (fontPx * SCROLL_LINE_HEIGHT)));
}

function layoutOf(lines: readonly string[], fontPx: number, squeezed: boolean): ScrollTextLayout {
  const lineHeightPx = fontPx * SCROLL_LINE_HEIGHT;
  const cap = fontPx * SCROLL_CAP_HEIGHT_RATIO;
  const block = cap + (lines.length - 1) * lineHeightPx;
  const first = SCROLL_TEXT_BOX.y + (SCROLL_TEXT_BOX.height - block) / 2 + cap;
  const baselines: number[] = [];
  for (let i = 0; i < lines.length; i++) baselines.push(first + i * lineHeightPx);
  return {
    lines,
    fontPx,
    lineHeightPx,
    baselines,
    centerX: SCROLL_TEXT_BOX.x + SCROLL_TEXT_BOX.width / 2,
    maxWidthPx: SCROLL_TEXT_BOX.width,
    squeezed,
  };
}

/**
 * Fits the prompt into the text box: the largest font size from `SCROLL_FONT_MAX_PX` down to
 * `SCROLL_FONT_MIN_PX` at which the wrapped lines are all narrow enough and fit the box height.
 * When none does, the smallest size is used, extra lines are joined into the last one, and the
 * drawer squeezes it. Every word is always drawn.
 */
export function fitScrollText(prompt: string, measure: MeasureScrollText): ScrollTextLayout {
  const width = SCROLL_TEXT_BOX.width;
  for (let fontPx = SCROLL_FONT_MAX_PX; fontPx >= SCROLL_FONT_MIN_PX; fontPx -= SCROLL_FONT_STEP_PX) {
    const lines = wrapWords(prompt, measure, fontPx, width);
    if (lines.length <= maxLines(fontPx) && lines.every((line) => fits(measure(line, fontPx), width))) {
      return layoutOf(lines, fontPx, false);
    }
  }
  const fontPx = SCROLL_FONT_MIN_PX;
  const lines = wrapWords(prompt, measure, fontPx, width);
  const keep = maxLines(fontPx);
  if (lines.length > keep) {
    const tail = lines.splice(keep - 1).join(' ');
    lines.push(tail);
  }
  return layoutOf(lines, fontPx, true);
}
