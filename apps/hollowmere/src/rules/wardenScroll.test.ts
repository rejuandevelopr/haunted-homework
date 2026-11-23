import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  WARDEN_FONT_MAX_PX,
  WARDEN_FONT_MIN_PX,
  WARDEN_SCROLL_TEXT_BOX,
  fitWardenText,
} from './wardenScroll';

/** Every character is 0.5 em wide, so widths are exact. */
const measure = (text: string, sizePx: number): number => text.length * sizePx * 0.5;

describe('fitWardenText', () => {
  it('draws a short prompt big, on one line', () => {
    const layout = fitWardenText('1/2 = ?', measure);
    expect(layout.lines).toEqual(['1/2 = ?']);
    expect(layout.fontPx).toBe(WARDEN_FONT_MAX_PX);
    expect(layout.squeezed).toBe(false);
  });

  it('wraps a long prompt inside the text box', () => {
    const layout = fitWardenText('Which fraction is equivalent to three quarters of twenty', measure);
    expect(layout.lines.length).toBeGreaterThan(1);
    for (const line of layout.lines) expect(measure(line, layout.fontPx)).toBeLessThanOrEqual(WARDEN_SCROLL_TEXT_BOX.width);
    expect(layout.baselines[0]).toBeGreaterThan(WARDEN_SCROLL_TEXT_BOX.y);
    expect(layout.baselines[layout.baselines.length - 1]!).toBeLessThan(WARDEN_SCROLL_TEXT_BOX.y + WARDEN_SCROLL_TEXT_BOX.height);
  });

  it('keeps every word, even when the prompt cannot fit', () => {
    const prompt = Array.from({ length: 80 }, (_, i) => 'word' + String(i)).join(' ');
    const layout = fitWardenText(prompt, measure);
    expect(layout.squeezed).toBe(true);
    expect(layout.fontPx).toBe(WARDEN_FONT_MIN_PX);
    expect(layout.lines.join(' ')).toBe(prompt);
  });

  it('never drops or changes a word, for any prompt', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1, maxLength: 12 }).filter((w) => !/\s/.test(w)), { maxLength: 40 }), (words) => {
        const prompt = words.join(' ');
        const layout = fitWardenText(prompt, measure);
        expect(layout.lines.join(' ')).toBe(prompt);
        expect(layout.fontPx).toBeGreaterThanOrEqual(WARDEN_FONT_MIN_PX);
        expect(layout.fontPx).toBeLessThanOrEqual(WARDEN_FONT_MAX_PX);
      }),
      { numRuns: 100 },
    );
  });
});
