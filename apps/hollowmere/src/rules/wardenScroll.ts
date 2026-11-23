// Pure: the layout of the prompt on the scroll in the Pumpkin Warden's hand (requirement 16.1, design 5.9). A
// tall 512 x 640 parchment shows the current question in dark ink, like the step scroll of `zone4-boss.jpg`.
// This module holds the numbers and fits the prompt into the text box with the same word wrap as the world
// parchment; the canvas calls live in `entities/PumpkinWarden.ts`. The text measure is injected, so this runs
// without a canvas. No DOM, no three.js.
import { wrapWords, type MeasureScrollText } from './worldScroll';
import type { PixelRect } from './signAtlas';

export const WARDEN_SCROLL_WIDTH_PX = 512;
export const WARDEN_SCROLL_HEIGHT_PX = 640;
/** Where the prompt lines go: clear of the rolled ends at the top and the bottom. */
export const WARDEN_SCROLL_TEXT_BOX: PixelRect = { x: 52, y: 100, width: 408, height: 440 };
/** Height of each rolled end (top and bottom). */
export const WARDEN_SCROLL_ROLL_PX = 64;
export const WARDEN_SCROLL_BORDER_PX = 8;

export const WARDEN_FONT_MAX_PX = 84;
export const WARDEN_FONT_MIN_PX = 32;
export const WARDEN_FONT_STEP_PX = 4;
export const WARDEN_LINE_HEIGHT = 1.12;
export const WARDEN_CAP_HEIGHT_RATIO = 0.7;

export interface WardenTextLayout {
  /** The prompt in lines. `lines.join(' ')` is the prompt with runs of white space made single spaces. */
  readonly lines: readonly string[];
  readonly fontPx: number;
  /** Alphabetic baseline of each line, centered in the text box. */
  readonly baselines: readonly number[];
  readonly centerX: number;
  readonly maxWidthPx: number;
  /** True when the prompt fits nowhere and the last line is squeezed sideways when drawn. */
  readonly squeezed: boolean;
}

function maxLines(fontPx: number): number {
  return Math.max(1, Math.floor(WARDEN_SCROLL_TEXT_BOX.height / (fontPx * WARDEN_LINE_HEIGHT)));
}

function layoutOf(lines: readonly string[], fontPx: number, squeezed: boolean): WardenTextLayout {
  const lineHeight = fontPx * WARDEN_LINE_HEIGHT;
  const cap = fontPx * WARDEN_CAP_HEIGHT_RATIO;
  const block = cap + (lines.length - 1) * lineHeight;
  const first = WARDEN_SCROLL_TEXT_BOX.y + (WARDEN_SCROLL_TEXT_BOX.height - block) / 2 + cap;
  const baselines: number[] = [];
  for (let i = 0; i < lines.length; i++) baselines.push(first + i * lineHeight);
  return {
    lines,
    fontPx,
    baselines,
    centerX: WARDEN_SCROLL_TEXT_BOX.x + WARDEN_SCROLL_TEXT_BOX.width / 2,
    maxWidthPx: WARDEN_SCROLL_TEXT_BOX.width,
    squeezed,
  };
}

/**
 * Fits the prompt into the text box: the largest font size from `WARDEN_FONT_MAX_PX` down to
 * `WARDEN_FONT_MIN_PX` at which every wrapped line is narrow enough and the lines fit the box height. When none
 * does, the smallest size is used and the extra lines are joined into the last one. Every word is always drawn.
 */
export function fitWardenText(prompt: string, measure: MeasureScrollText): WardenTextLayout {
  const width = WARDEN_SCROLL_TEXT_BOX.width;
  for (let fontPx = WARDEN_FONT_MAX_PX; fontPx >= WARDEN_FONT_MIN_PX; fontPx -= WARDEN_FONT_STEP_PX) {
    const lines = wrapWords(prompt, measure, fontPx, width);
    if (lines.length <= maxLines(fontPx) && lines.every((line) => measure(line, fontPx) <= width)) {
      return layoutOf(lines, fontPx, false);
    }
  }
  const fontPx = WARDEN_FONT_MIN_PX;
  const lines = wrapWords(prompt, measure, fontPx, width);
  const keep = maxLines(fontPx);
  if (lines.length > keep) {
    const tail = lines.splice(keep - 1).join(' ');
    lines.push(tail);
  }
  return layoutOf(lines, fontPx, true);
}
