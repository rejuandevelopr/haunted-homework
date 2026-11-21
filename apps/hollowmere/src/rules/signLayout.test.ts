import { answerMarker } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import {
  SIGN_FONT_PX,
  SIGN_LINE_HEIGHT,
  SIGN_MIN_FONT_PX,
  SIGN_MIN_TEXT_METERS,
  SIGN_PAD_Y_PX,
  SIGN_SLOT_HEIGHT_PX,
  SIGN_SLOT_WIDTH_PX,
  fitSign,
  minTextHeightMeters,
  signContent,
  type MeasureText,
} from './signLayout';

/** A monospace stand in for canvas measureText: every character is 0.55 em wide. */
const mono: MeasureText = (text, sizePx) => text.length * 0.55 * sizePx;

/** Screen pixels of the sign text at `distance` meters, 1080p, 70 degree vertical field of view. */
function screenPx(textHeightMeters: number, distance: number): number {
  return textHeightMeters / minTextHeightMeters(1, distance, 70, 1080);
}

describe('minTextHeightMeters', () => {
  it('needs 0.187 m for 24 px at 6 m, 1080p, 70 degrees, which the minimum covers', () => {
    const needed = minTextHeightMeters(24, 6, 70, 1080);
    expect(needed).toBeCloseTo(0.1867, 3);
    expect(SIGN_MIN_TEXT_METERS).toBeGreaterThanOrEqual(needed);
  });

  it('grows with distance and pixels, shrinks with screen height', () => {
    expect(minTextHeightMeters(24, 3, 70, 1080)).toBeCloseTo(minTextHeightMeters(24, 6, 70, 1080) / 2, 10);
    expect(minTextHeightMeters(48, 6, 70, 1080)).toBeCloseTo(2 * minTextHeightMeters(24, 6, 70, 1080), 10);
    expect(minTextHeightMeters(24, 6, 70, 2160)).toBeCloseTo(minTextHeightMeters(24, 6, 70, 1080) / 2, 10);
  });
});

describe('fitSign', () => {
  it('puts short text on one line at the base font, at least 24 px tall at 6 m', () => {
    const layout = fitSign('3/4', mono);
    expect(layout.lines).toEqual(['3/4']);
    expect(layout.fontPx).toBe(SIGN_FONT_PX);
    expect(layout.squeezed).toBe(false);
    expect(layout.textHeightMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
    expect(screenPx(layout.textHeightMeters, 6)).toBeGreaterThanOrEqual(24);
    expect(layout.widthPx).toBeLessThan(SIGN_SLOT_WIDTH_PX);
    expect(layout.heightPx).toBeCloseTo(2 * SIGN_PAD_Y_PX + SIGN_FONT_PX * SIGN_LINE_HEIGHT, 10);
  });

  it('fits two lines of the base font inside one slot', () => {
    expect(2 * SIGN_PAD_Y_PX + 2 * SIGN_FONT_PX * SIGN_LINE_HEIGHT).toBeLessThanOrEqual(SIGN_SLOT_HEIGHT_PX);
  });

  it('wraps text that is too wide for one line and grows the sign taller', () => {
    const one = fitSign('1/2', mono);
    const two = fitSign('two fifths', mono);
    expect(two.lines).toEqual(['two', 'fifths']);
    expect(two.fontPx).toBe(SIGN_FONT_PX);
    expect(two.heightMeters).toBeGreaterThan(one.heightMeters);
    expect(two.textHeightMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
  });

  it('splits at one space so the text stays unchanged', () => {
    const text = 'seven  twelfths';
    const layout = fitSign(text, mono);
    expect(layout.lines).toHaveLength(2);
    expect(layout.lines.join(' ')).toBe(text);
  });

  it('uses a smaller font and a larger world sign before it squeezes', () => {
    const layout = fitSign('Water evaporates', mono);
    expect(layout.lines).toEqual(['Water', 'evaporates']);
    expect(layout.fontPx).toBeLessThan(SIGN_FONT_PX);
    expect(layout.fontPx).toBeGreaterThanOrEqual(SIGN_MIN_FONT_PX);
    expect(layout.squeezed).toBe(false);
    expect(layout.metersPerPx).toBeGreaterThan(fitSign('3/4', mono).metersPerPx);
    expect(layout.textHeightMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
  });

  it('squeezes a long word sideways instead of shrinking the text below the minimum', () => {
    const layout = fitSign('photosynthesisphotosynthesis', mono);
    expect(layout.lines).toEqual(['photosynthesisphotosynthesis']);
    expect(layout.fontPx).toBe(SIGN_MIN_FONT_PX);
    expect(layout.squeezed).toBe(true);
    expect(layout.widthPx).toBeLessThanOrEqual(SIGN_SLOT_WIDTH_PX);
    expect(layout.heightPx).toBeLessThanOrEqual(SIGN_SLOT_HEIGHT_PX);
    expect(layout.textHeightMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
  });

  it('never wraps with maxLines 1', () => {
    const layout = fitSign('two fifths', mono, 1);
    expect(layout.lines).toEqual(['two fifths']);
    expect(layout.textHeightMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
  });

  it('stays inside the slot and readable when the measure returns nonsense', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -5]) {
      const layout = fitSign('one half', () => bad);
      expect(layout.squeezed).toBe(true);
      expect(layout.lines.join(' ')).toBe('one half');
      expect(layout.widthPx).toBeLessThanOrEqual(SIGN_SLOT_WIDTH_PX);
      expect(layout.heightPx).toBeLessThanOrEqual(SIGN_SLOT_HEIGHT_PX);
      expect(Number.isFinite(layout.widthMeters)).toBe(true);
      expect(layout.textHeightMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
    }
  });
});

describe('signContent', () => {
  it('uses the kit marker and the option text unchanged', () => {
    for (let i = 0; i < 5; i++) {
      const content = signContent(i, '5/8', mono);
      expect(content.marker).toBe(answerMarker(i));
      expect(content.text).toBe('5/8');
      expect(content.layout.lines).toEqual(['5/8']);
    }
  });
});
