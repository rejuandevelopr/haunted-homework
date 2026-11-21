import { describe, expect, it } from 'vitest';
import {
  SCROLL_CANVAS_HEIGHT_PX,
  SCROLL_CANVAS_WIDTH_PX,
  SCROLL_FONT_MAX_PX,
  SCROLL_FONT_MIN_PX,
  SCROLL_HEIGHT_METERS,
  SCROLL_ROLLS,
  SCROLL_TAG,
  SCROLL_TEXT_BOX,
  SCROLL_WIDTH_METERS,
  fitScrollText,
  scrollFont,
  wrapWords,
  type MeasureScrollText,
} from './worldScroll';

/** A condensed font stand in: 0.45 of the font size per character. */
const measure: MeasureScrollText = (text, sizePx) => text.length * sizePx * 0.45;

/** 220 characters, the longest prompt the validator allows. */
const LONGEST = 'Which fraction is the same as two quarters of a pumpkin pie cut '.repeat(4).slice(0, 220).trim();

describe('world parchment layout', () => {
  it('keeps the canvas and the plane at the same 2:1 shape, with the text clear of the rolls and the tag', () => {
    expect(SCROLL_CANVAS_WIDTH_PX / SCROLL_CANVAS_HEIGHT_PX).toBe(SCROLL_WIDTH_METERS / SCROLL_HEIGHT_METERS);
    const box = SCROLL_TEXT_BOX;
    expect(box.x).toBeGreaterThan(SCROLL_ROLLS[0].x + SCROLL_ROLLS[0].width);
    expect(box.x + box.width).toBeLessThan(SCROLL_ROLLS[1].x);
    expect(box.y).toBeGreaterThan(SCROLL_TAG.y + SCROLL_TAG.height);
    expect(box.y + box.height).toBeLessThanOrEqual(SCROLL_CANVAS_HEIGHT_PX);
  });

  it('uses the bold condensed sans of the HUD scroll', () => {
    expect(scrollFont(60)).toMatch(/^800 60px "Barlow Condensed", /);
  });
});

describe('wrapWords', () => {
  it('wraps at spaces without dropping or changing a word', () => {
    const lines = wrapWords('What is 3/4 of 12 <b>pumpkins</b>?', measure, 80, 300);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('What is 3/4 of 12 <b>pumpkins</b>?');
    for (const line of lines) {
      if (line.includes(' ')) expect(measure(line, 80)).toBeLessThanOrEqual(300);
    }
  });

  it('gives a word wider than the line a line of its own', () => {
    expect(wrapWords('a supercalifragilistic b', measure, 80, 200)).toEqual(['a', 'supercalifragilistic', 'b']);
  });
});

describe('fitScrollText', () => {
  it('draws a short prompt at the largest size, wrapped to the box width and centered in the text box', () => {
    const layout = fitScrollText('Which is bigger than 2/3?', measure);
    expect(layout.fontPx).toBe(SCROLL_FONT_MAX_PX);
    expect(layout.lines).toEqual(['Which is bigger', 'than 2/3?']);
    expect(fitScrollText('Is 1/2 = 2/4?', measure).lines).toEqual(['Is 1/2 = 2/4?']);
    expect(layout.squeezed).toBe(false);
    expect(layout.centerX).toBe(SCROLL_TEXT_BOX.x + SCROLL_TEXT_BOX.width / 2);
  });

  it('fits the longest allowed prompt inside the box by wrapping and stepping the size down', () => {
    expect(LONGEST.length).toBeLessThanOrEqual(220);
    const layout = fitScrollText(LONGEST, measure);
    expect(layout.squeezed).toBe(false);
    expect(layout.fontPx).toBeLessThan(SCROLL_FONT_MAX_PX);
    expect(layout.fontPx).toBeGreaterThanOrEqual(SCROLL_FONT_MIN_PX);
    expect(layout.lines.join(' ')).toBe(LONGEST.split(/\s+/).join(' '));
    for (const line of layout.lines) expect(measure(line, layout.fontPx)).toBeLessThanOrEqual(SCROLL_TEXT_BOX.width);
    const top = layout.baselines[0]! - layout.fontPx * 0.7;
    expect(top).toBeGreaterThanOrEqual(SCROLL_TEXT_BOX.y - 1e-9);
    expect(layout.baselines.at(-1)!).toBeLessThanOrEqual(SCROLL_TEXT_BOX.y + SCROLL_TEXT_BOX.height);
  });

  it('squeezes a prompt that fits nowhere but still draws every word', () => {
    // Wide enough that the prompt needs more lines than the text box holds even at the smallest size.
    const wide: MeasureScrollText = (text, sizePx) => text.length * sizePx * 3;
    const prompt = 'one two three four five six seven eight nine ten eleven twelve';
    const layout = fitScrollText(prompt, wide);
    expect(layout.squeezed).toBe(true);
    expect(layout.fontPx).toBe(SCROLL_FONT_MIN_PX);
    expect(layout.lines.join(' ')).toBe(prompt);
    expect(layout.lines.length * layout.lineHeightPx).toBeLessThanOrEqual(SCROLL_TEXT_BOX.height);
  });
});
