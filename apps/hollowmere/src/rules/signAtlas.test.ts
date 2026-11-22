import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ANSWER_MARKERS, MAX_OPTIONS } from '@hlk/kit';
import {
  DEFAULT_SIGN_STYLE,
  HIGH_CONTRAST_SIGN_STYLE,
  SIGN_ATLAS_HEIGHT_PX,
  SIGN_ATLAS_WIDTH_PX,
  SIGN_ATLAS_SLOTS,
  SIGN_SLOTS,
  markerCircleRadius,
  markerPolygon,
  signPlacement,
  signSlotRect,
  signSlotUv,
  signStyle,
  type SignUv,
} from './signAtlas';
import {
  SIGN_CAP_HEIGHT_RATIO,
  SIGN_SLOT_HEIGHT_PX,
  SIGN_SLOT_WIDTH_PX,
  fitSign,
  type MeasureText,
} from './signLayout';

/** A monospace measure: every character is 0.6 of the font size wide. */
const mono: MeasureText = (text, sizePx) => text.length * sizePx * 0.6;

function uv(): SignUv {
  return { offsetU: 0, offsetV: 0, scaleU: 0, scaleV: 0 };
}

describe('signSlotRect', () => {
  it('has one 512 x 256 slot per answer wisp, two rows of four inside the 2048 x 1024 atlas', () => {
    expect(SIGN_SLOTS).toBeGreaterThanOrEqual(MAX_OPTIONS);
    expect(signSlotRect(0)).toEqual({ x: 0, y: 0, width: 512, height: 256 });
    expect(signSlotRect(3)).toEqual({ x: 1536, y: 0, width: 512, height: 256 });
    expect(signSlotRect(4)).toEqual({ x: 0, y: 256, width: 512, height: 256 });
    expect(signSlotRect(7)).toEqual({ x: 1536, y: 256, width: 512, height: 256 });
  });

  it('slots lie inside the atlas and never overlap', () => {
    const rects = Array.from({ length: SIGN_SLOTS }, (_, i) => signSlotRect(i));
    for (const r of rects) {
      expect(r.x + r.width).toBeLessThanOrEqual(SIGN_ATLAS_WIDTH_PX);
      expect(r.y + r.height).toBeLessThanOrEqual(SIGN_ATLAS_HEIGHT_PX);
    }
    for (let a = 0; a < rects.length; a++) {
      for (let b = a + 1; b < rects.length; b++) {
        const p = rects[a]!;
        const q = rects[b]!;
        const apart = p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y;
        expect(apart).toBe(true);
      }
    }
  });

  it('lets an atlas with a wider slot limit use all 16 slots of the canvas and rejects the rest', () => {
    expect(SIGN_ATLAS_SLOTS).toBe(16);
    expect(signSlotRect(8, SIGN_ATLAS_SLOTS)).toEqual({ x: 0, y: 512, width: 512, height: 256 });
    expect(signSlotRect(15, SIGN_ATLAS_SLOTS)).toEqual({ x: 1536, y: 768, width: 512, height: 256 });
    expect(() => signSlotRect(8)).toThrow(RangeError);
    expect(() => signSlotRect(16, SIGN_ATLAS_SLOTS)).toThrow(RangeError);
    // A limit above the canvas capacity is capped.
    expect(() => signSlotRect(16, 99)).toThrow(RangeError);
    expect(signSlotUv(9, 100, 50, uv(), SIGN_ATLAS_SLOTS).offsetU).toBeCloseTo((512 + 0.5) / SIGN_ATLAS_WIDTH_PX, 9);
  });

  it('rejects slots outside 0 to 7', () => {
    expect(() => signSlotRect(-1)).toThrow(RangeError);
    expect(() => signSlotRect(SIGN_SLOTS)).toThrow(RangeError);
    expect(() => signSlotRect(1.5)).toThrow(RangeError);
  });
});

describe('signSlotUv', () => {
  it('maps the unit quad onto the used part of its slot only, inset by half a texel', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: SIGN_SLOTS - 1 }),
        fc.integer({ min: 2, max: SIGN_SLOT_WIDTH_PX }),
        fc.integer({ min: 2, max: SIGN_SLOT_HEIGHT_PX }),
        (slot, w, h) => {
          const rect = signSlotRect(slot);
          const out = signSlotUv(slot, w, h, uv());
          // Corners of the quad in canvas pixels (v up, so v = 1 is canvas row 0).
          const left = out.offsetU * SIGN_ATLAS_WIDTH_PX;
          const right = (out.offsetU + out.scaleU) * SIGN_ATLAS_WIDTH_PX;
          const bottom = (1 - out.offsetV) * SIGN_ATLAS_HEIGHT_PX;
          const top = (1 - out.offsetV - out.scaleV) * SIGN_ATLAS_HEIGHT_PX;
          expect(left).toBeCloseTo(rect.x + 0.5, 6);
          expect(right).toBeCloseTo(rect.x + w - 0.5, 6);
          expect(top).toBeCloseTo(rect.y + 0.5, 6);
          expect(bottom).toBeCloseTo(rect.y + h - 0.5, 6);
          expect(out.scaleU).toBeGreaterThan(0);
          expect(out.scaleV).toBeGreaterThan(0);
        },
      ),
    );
  });

  it('writes into the given object and returns it', () => {
    const out = uv();
    expect(signSlotUv(2, 300, 120, out)).toBe(out);
  });
});

describe('signStyle', () => {
  it('high contrast is bone with ink text and an ink border at least twice the default (requirement 6.4)', () => {
    expect(signStyle(false)).toBe(DEFAULT_SIGN_STYLE);
    expect(signStyle(true)).toBe(HIGH_CONTRAST_SIGN_STYLE);
    expect(DEFAULT_SIGN_STYLE.borderPx).toBe(6);
    expect(HIGH_CONTRAST_SIGN_STYLE.borderPx).toBe(14);
    expect(HIGH_CONTRAST_SIGN_STYLE.borderPx).toBeGreaterThanOrEqual(2 * DEFAULT_SIGN_STYLE.borderPx);
    expect(HIGH_CONTRAST_SIGN_STYLE.markerOutlinePx).toBeGreaterThan(DEFAULT_SIGN_STYLE.markerOutlinePx);
    expect(HIGH_CONTRAST_SIGN_STYLE.background).toBe('bone');
    expect(HIGH_CONTRAST_SIGN_STYLE.text).toBe('ink');
    expect(HIGH_CONTRAST_SIGN_STYLE.border).toBe('ink');
    expect(DEFAULT_SIGN_STYLE.background).toBe('bone');
    expect(DEFAULT_SIGN_STYLE.text).toBe('ink');
  });
});

describe('markerPolygon', () => {
  it('gives every kit marker its own shape inside the marker box', () => {
    const counts = ANSWER_MARKERS.map((m) => markerPolygon(m, 100, 50, 60).length / 2);
    expect(counts).toEqual([0, 4, 3, 4]); // circle, square, triangle, diamond
    expect(markerPolygon('square', 0, 0, 10)).not.toEqual(markerPolygon('diamond', 0, 0, 10));
    for (const marker of ANSWER_MARKERS) {
      const points = markerPolygon(marker, 100, 50, 60);
      for (let i = 0; i < points.length; i += 2) {
        expect(Math.abs(points[i]! - 100)).toBeLessThanOrEqual(30);
        expect(Math.abs(points[i + 1]! - 50)).toBeLessThanOrEqual(30);
      }
    }
    expect(markerCircleRadius(60)).toBeLessThanOrEqual(30);
  });
});

describe('signPlacement', () => {
  it('keeps the marker and every line inside the sign, with the text right of the marker', () => {
    const texts = ['3/4', 'Seven tenths of a pizza', 'A really quite long answer about fractions and halves'];
    for (const text of texts) {
      const layout = fitSign(text, mono);
      const place = signPlacement(layout);
      expect(place.baselines).toHaveLength(layout.lines.length);
      expect(place.markerCx - layout.markerPx / 2).toBeGreaterThan(HIGH_CONTRAST_SIGN_STYLE.borderPx);
      expect(place.textX).toBeGreaterThan(place.markerCx + layout.markerPx / 2);
      const cap = layout.fontPx * SIGN_CAP_HEIGHT_RATIO;
      expect(place.baselines[0]! - cap).toBeGreaterThan(HIGH_CONTRAST_SIGN_STYLE.borderPx);
      expect(place.baselines[place.baselines.length - 1]!).toBeLessThan(layout.heightPx - HIGH_CONTRAST_SIGN_STYLE.borderPx);
      expect(place.markerCy).toBe(layout.heightPx / 2);
    }
  });
});
