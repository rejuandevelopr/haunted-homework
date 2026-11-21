import { answerMarker } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  SIGN_CAP_HEIGHT_RATIO,
  SIGN_FONT_PX,
  SIGN_MARKER_GAP_PX,
  SIGN_MIN_FONT_PX,
  SIGN_MIN_TEXT_METERS,
  SIGN_PAD_X_PX,
  SIGN_PAD_Y_PX,
  SIGN_SLOT_HEIGHT_PX,
  SIGN_SLOT_WIDTH_PX,
  fitSign,
  minTextHeightMeters,
  signContent,
  type MeasureText,
  type SignLayout,
} from './signLayout';

/** Vertical field of view of the game camera (`new PerspectiveCamera(70, ...)` in src/main.ts). */
const CAMERA_FOV_DEG = 70;
const SCREEN_HEIGHT_PX = 1080;
const MIN_SCREEN_PX = 24;
const MAX_DISTANCE_METERS = 6;

// Option texts: free unicode graphemes, space separated words (single and double spaces),
// long words with no space to wrap at, and fraction style answers.
const arbWord = fc.oneof(
  fc.string({ unit: 'grapheme', minLength: 1, maxLength: 12 }),
  fc.string({ unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'), minLength: 1, maxLength: 14 }),
  fc.constantFrom('½', '¾', 'évaporation', 'Wasser', '光合作用', '水循环', 'ghost👻', 'naïve'),
);
const arbText: fc.Arbitrary<string> = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 40 }),
  fc
    .tuple(fc.array(arbWord, { minLength: 1, maxLength: 6 }), fc.array(fc.constantFrom(' ', '  '), { minLength: 5, maxLength: 5 }))
    .map(([words, gaps]) => words.reduce((acc, w, i) => (i === 0 ? w : acc + gaps[i - 1]! + w), '')),
  fc.string({ unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'), minLength: 15, maxLength: 60 }),
  fc.tuple(fc.integer({ min: 0, max: 999 }), fc.integer({ min: 1, max: 999 })).map(([n, d]) => `${n}/${d}`),
);

// Canvas like measures: width grows linearly with the font size, wide (CJK, emoji) characters
// take more room than latin ones. A few measures return nonsense, as a broken canvas might.
const arbMeasure: fc.Arbitrary<MeasureText> = fc.oneof(
  {
    weight: 9,
    arbitrary: fc
      .record({
        latin: fc.double({ min: 0.3, max: 1.2, noNaN: true }),
        wide: fc.double({ min: 0.8, max: 2, noNaN: true }),
        space: fc.double({ min: 0.15, max: 0.6, noNaN: true }),
        extra: fc.double({ min: 0, max: 0.2, noNaN: true }),
      })
      .map(({ latin, wide, space, extra }): MeasureText => (text, sizePx) => {
        let em = text.length > 0 ? extra : 0;
        for (const ch of text) {
          const cp = ch.codePointAt(0)!;
          em += ch === ' ' ? space : cp >= 0x2e80 ? wide : latin;
        }
        return em * sizePx;
      }),
  },
  {
    weight: 1,
    arbitrary: fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, -5).map((bad): MeasureText => () => bad),
  },
);

/** Screen pixels covered by `meters` of height at `distance`, 1080p, the game camera's field of view. */
function screenPx(meters: number, distance: number): number {
  return meters / minTextHeightMeters(1, distance, CAMERA_FOV_DEG, SCREEN_HEIGHT_PX);
}

function expectLayoutFits(layout: SignLayout, text: string, measure: MeasureText, maxLines: 1 | 2): void {
  // Text unchanged: one line, or the text split at exactly one space.
  expect(layout.lines.length).toBeGreaterThanOrEqual(1);
  expect(layout.lines.length).toBeLessThanOrEqual(maxLines);
  expect(layout.lines.join(' ')).toBe(text);

  // Inside one atlas slot.
  expect(layout.fontPx).toBeGreaterThanOrEqual(SIGN_MIN_FONT_PX);
  expect(layout.fontPx).toBeLessThanOrEqual(SIGN_FONT_PX);
  expect(layout.widthPx).toBeGreaterThan(0);
  expect(layout.heightPx).toBeGreaterThan(0);
  expect(layout.widthPx).toBeLessThanOrEqual(SIGN_SLOT_WIDTH_PX);
  expect(layout.heightPx).toBeLessThanOrEqual(SIGN_SLOT_HEIGHT_PX);
  expect(layout.textMaxWidthPx).toBeGreaterThan(0);
  expect(2 * SIGN_PAD_X_PX + layout.markerPx + SIGN_MARKER_GAP_PX + layout.textMaxWidthPx).toBeLessThanOrEqual(
    SIGN_SLOT_WIDTH_PX,
  );
  expect(2 * SIGN_PAD_Y_PX + layout.lines.length * layout.lineHeightPx).toBeLessThanOrEqual(SIGN_SLOT_HEIGHT_PX);
  expect(layout.markerPx).toBeLessThanOrEqual(layout.heightPx - 2 * SIGN_PAD_Y_PX);
  if (!layout.squeezed) {
    for (const line of layout.lines) {
      const width = measure(line, layout.fontPx);
      expect(width).toBeGreaterThanOrEqual(0);
      expect(width).toBeLessThanOrEqual(layout.textMaxWidthPx);
    }
  }

  // World size is finite and consistent with the slot pixels.
  expect(Number.isFinite(layout.metersPerPx) && layout.metersPerPx > 0).toBe(true);
  expect(layout.widthMeters).toBeCloseTo(layout.widthPx * layout.metersPerPx, 10);
  expect(layout.heightMeters).toBeCloseTo(layout.heightPx * layout.metersPerPx, 10);

  // Readable: the reported and the actually drawn cap height are never below the minimum.
  const drawnCapMeters = layout.fontPx * SIGN_CAP_HEIGHT_RATIO * layout.metersPerPx;
  expect(layout.textHeightMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
  expect(drawnCapMeters).toBeGreaterThanOrEqual(SIGN_MIN_TEXT_METERS);
}

describe('sign layout properties', () => {
  // Feature: hollowmere-gameplay, Property 27: Signs show the kit marker at a readable size
  // **Validates: Requirements 6.2, 6.3**
  it('shows answerMarker(index) and the option text unchanged, fits the slot and is at least 24 px tall up to 6 m at 1080p', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4 }),
        arbText,
        arbMeasure,
        fc.double({ min: 0.1, max: MAX_DISTANCE_METERS, noNaN: true }),
        (index, text, measure, distance) => {
          const content = signContent(index, text, measure);
          expect(content.marker).toBe(answerMarker(index));
          expect(content.text).toBe(text);
          expectLayoutFits(content.layout, text, measure, 2);

          const drawnCapMeters = content.layout.fontPx * SIGN_CAP_HEIGHT_RATIO * content.layout.metersPerPx;
          expect(screenPx(drawnCapMeters, distance)).toBeGreaterThanOrEqual(MIN_SCREEN_PX);
          expect(screenPx(drawnCapMeters, MAX_DISTANCE_METERS)).toBeGreaterThanOrEqual(MIN_SCREEN_PX);

          const single = fitSign(text, measure, 1);
          expectLayoutFits(single, text, measure, 1);
          expect(screenPx(single.fontPx * SIGN_CAP_HEIGHT_RATIO * single.metersPerPx, MAX_DISTANCE_METERS)).toBeGreaterThanOrEqual(
            MIN_SCREEN_PX,
          );
        },
      ),
      { numRuns: 300 },
    );
  });
});
