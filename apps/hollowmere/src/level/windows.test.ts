import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { paletteColor } from '../render/palette';
import { DEFAULT_POST_SETTINGS } from '../render/postSettings';
import { entryMatrix, parseLayout, type LayoutBounds, type PlacedEntry } from './layout';
import { STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from './street.layout';
import {
  SILL_CANDLE,
  WINDOW_GLOW,
  WINDOW_GLOW_BANDS,
  WINDOW_GLOW_REST,
  WINDOW_GLOW_SIZE,
  WINDOW_OPENINGS,
  createWindowGlowTexture,
  glowCenterU,
  isWindowLit,
  paneGlowSide,
  windowCandles,
  windowGlowAt,
  windowGlowTexel,
  windowPaneMatrices,
  type SillCandle,
} from './windows';

const street = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
const bounds: LayoutBounds = { min: [-20, -1, -20], max: [20, 20, 20] };
const SILL_KITS = ['wall_timber_window', 'wall_timber_shutters'] as const;

/** A candle's base in its wall's model space (scale 1). */
function baseInModel(candle: SillCandle, wall: PlacedEntry): Vector3 {
  return candle.base.clone().applyMatrix4(entryMatrix(wall).invert());
}

/** The world up axis of a matrix, normalized. */
function upAxis(matrix: Matrix4): Vector3 {
  const position = new Vector3();
  const rotation = new Quaternion();
  matrix.decompose(position, rotation, new Vector3());
  return new Vector3(0, 1, 0).applyQuaternion(rotation);
}

describe('window candles on the street', () => {
  const lit = street.filter((entry) => WINDOW_OPENINGS[entry.kit]?.sill && isWindowLit(entry));
  const candles = windowCandles(street);

  it('puts one candle on every lit window with a sill, and none on dark windows', () => {
    expect(lit.length).toBeGreaterThan(5);
    expect(candles).toHaveLength(lit.length);
    expect(candles).toHaveLength(windowPaneMatrices(street, true).length);
    expect(windowPaneMatrices(street, true, -1).length + windowPaneMatrices(street, true, 1).length).toBe(lit.length);
  });

  it('centers each lit pane glow on its candle', () => {
    // The pane geometry is PlaneGeometry(1, 1).rotateY(PI / 2): u runs from local z 0.5 to -0.5.
    candles.forEach((candle, i) => {
      const wall = lit[i]!;
      const side = paneGlowSide(wall);
      const pane = windowPaneMatrices([wall], true, side)[0]!;
      const local = candle.base.clone().applyMatrix4(pane.clone().invert());
      expect(0.5 - local.z).toBeCloseTo(glowCenterU(side), 6);
      // On the sill: the bottom edge of the pane, give or take the frame overlap.
      expect(local.y + 0.5).toBeLessThan(0.15);
    });
  });

  it('stands each candle upright on its sill, inside the opening', () => {
    candles.forEach((candle, i) => {
      const wall = lit[i]!;
      const opening = WINDOW_OPENINGS[wall.kit]!;
      const local = baseInModel(candle, wall);
      expect(local.x).toBeCloseTo(opening.sill![0], 6);
      expect(local.y).toBeCloseTo(opening.sill![1], 6);
      expect(Math.abs(local.z)).toBeLessThan(opening.halfZ);
      expect(upAxis(candle.wax).y).toBeCloseTo(1, 6);
      expect(upAxis(candle.flame).y).toBeCloseTo(1, 6);
    });
  });

  it('sits the flame on the wick, right above the wax', () => {
    for (const candle of candles) {
      const wax = new Vector3().setFromMatrixPosition(candle.wax);
      const flame = new Vector3().setFromMatrixPosition(candle.flame);
      expect(candle.height).toBeGreaterThanOrEqual(SILL_CANDLE.minHeight);
      expect(candle.height).toBeLessThanOrEqual(SILL_CANDLE.maxHeight);
      expect(wax.y - candle.height / 2).toBeCloseTo(candle.base.y, 6);
      expect(flame.y - SILL_CANDLE.flameHeight / 2).toBeCloseTo(candle.base.y + candle.height + SILL_CANDLE.wick, 6);
      expect(Math.hypot(flame.x - wax.x, flame.z - wax.z)).toBeLessThan(1e-9);
    }
  });
});

describe('windowCandles', () => {
  it('follows any window entry: upright, on the sill, the same on every call', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SILL_KITS),
        fc.tuple(fc.double({ min: -15, max: 15, noNaN: true }), fc.double({ min: 0, max: 9, noNaN: true }), fc.double({ min: -15, max: 15, noNaN: true })),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: -0.15, max: 0.15, noNaN: true }),
        fc.double({ min: 1, max: 3, noNaN: true }),
        (kit, pos, rotY, rotZ, scale) => {
          const [wall] = parseLayout([{ kit, pos, rotY, rotZ, scale }], bounds);
          const candles = windowCandles([wall!]);
          expect(candles).toHaveLength(isWindowLit(wall!) ? 1 : 0);
          for (const candle of candles) {
            const local = baseInModel(candle, wall!);
            expect(local.y).toBeCloseTo(WINDOW_OPENINGS[kit]!.sill![1], 5);
            expect(Math.abs(local.z)).toBeLessThan(WINDOW_OPENINGS[kit]!.halfZ);
            expect(upAxis(candle.wax).y).toBeCloseTo(1, 6);
          }
          expect(windowCandles([wall!])).toEqual(candles);
        },
      ),
    );
  });
});

describe('window glow', () => {
  it('is brightest at the candle, dimmer above, faint at the far top corner', () => {
    expect(windowGlowAt(0.5, 0.02)).toBe(WINDOW_GLOW_BANDS[0]);
    expect(windowGlowAt(0.5, 0.45).level).toBeLessThan(WINDOW_GLOW_BANDS[0]!.level);
    expect(windowGlowAt(0.02, 0.98)).toBe(WINDOW_GLOW_REST);
    expect(windowGlowAt(0.7, 0.02, 0.7)).toBe(WINDOW_GLOW_BANDS[0]);
  });

  it('keeps every pane band under the bloom threshold, so only the flame blooms', () => {
    for (const band of [...WINDOW_GLOW_BANDS, WINDOW_GLOW_REST]) {
      const color = paletteColor(band.token).multiplyScalar(band.level * WINDOW_GLOW);
      const luminance = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
      expect(luminance).toBeLessThan(DEFAULT_POST_SETTINGS.bloom.luminanceThreshold);
    }
  });

  it('only ever dims going away from the candle, in hard bands', () => {
    const levels = [WINDOW_GLOW_REST, ...WINDOW_GLOW_BANDS].map((band) => band.level);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 0.95, noNaN: true }), (u, v) => {
        const here = windowGlowAt(u, v);
        expect(levels).toContain(here.level);
        expect(windowGlowAt(u, Math.min(v + 0.05, 1)).level).toBeLessThanOrEqual(here.level);
      }),
    );
  });

  it('stores each band as its token over the candle emissive color', () => {
    const [r, g, b] = windowGlowTexel({ reach: 1, level: 0.5, token: 'pumpkin' });
    const candle = paletteColor('candle');
    const pumpkin = paletteColor('pumpkin');
    expect(r * candle.r).toBeCloseTo(pumpkin.r * 0.5, 6);
    expect(g * candle.g).toBeCloseTo(pumpkin.g * 0.5, 6);
    expect(b * candle.b).toBeCloseTo(pumpkin.b * 0.5, 6);
    expect(windowGlowTexel({ reach: 1, level: 1, token: 'candle' })).toEqual([1, 1, 1]);
  });

  it('builds the emissive map with the candle core in the bottom row, on the candle side', () => {
    for (const side of [-1, 1] as const) {
      const texture = createWindowGlowTexture(side);
      const data = texture.image.data as Uint8Array;
      const at = (x: number, y: number): number => data[(y * WINDOW_GLOW_SIZE + x) * 4]!;
      expect(at(Math.floor(glowCenterU(side) * WINDOW_GLOW_SIZE), 0)).toBe(Math.round(windowGlowTexel(WINDOW_GLOW_BANDS[0]!)[0] * 255));
      // The far top corner is dark glass with a faint warmth.
      expect(at(side > 0 ? 0 : WINDOW_GLOW_SIZE - 1, WINDOW_GLOW_SIZE - 1)).toBeLessThan(40);
      texture.dispose();
    }
  });
});
