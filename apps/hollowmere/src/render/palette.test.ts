import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Color, SRGBColorSpace } from 'three';
import {
  LIGHT_ONLY_TOKENS,
  PALETTE,
  PALETTE_TOKENS,
  SKY_PALETTE,
  SKY_TOKENS,
  SURFACE_TOKENS,
  nearestToken,
  paletteColor,
  paletteHex,
  type PaletteToken,
} from './palette';

/** Hue in degrees and saturation (0 to 1) of a token, read in sRGB. */
function hueAndSaturation(token: PaletteToken): { hue: number; saturation: number } {
  const hsl = paletteColor(token).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  return { hue: hsl.h * 360, saturation: hsl.s };
}

describe('palette', () => {
  it('holds exactly the art-style.md tokens (Moonlit blue and pumpkin)', () => {
    expect(PALETTE).toEqual({
      'ink-night': '#0B1424',
      'night-navy': '#142640',
      'dusk-teal': '#1F4A5C',
      'stone-blue': '#4A5A6E',
      mist: '#9FB3C8',
      moonlight: '#DCE8F5',
      bone: '#EDE3CF',
      pumpkin: '#F28C28',
      candle: '#FFD27A',
      slime: '#8BD448',
      'blood-candy': '#D9344A',
      ink: '#0E0F14',
    });
    expect(PALETTE_TOKENS).toHaveLength(12);
  });

  it('holds the art-style.md time of day sky colors, apart from the surface palette', () => {
    expect(SKY_PALETTE).toEqual({
      'dawn-sky': '#3A6EA5',
      'dawn-horizon': '#F2A65A',
      sun: '#FFE3A3',
      'day-sky': '#7FB8E6',
    });
    for (const token of SKY_TOKENS) {
      expect(PALETTE_TOKENS).not.toContain(token);
      expect(SURFACE_TOKENS).not.toContain(token);
      expect('#' + paletteColor(token).getHexString().toUpperCase()).toBe(SKY_PALETTE[token]);
    }
    // Materials never snap to a sky color, even an exact match.
    for (const token of SKY_TOKENS) {
      expect(SURFACE_TOKENS).toContain(nearestToken(paletteHex(token)));
    }
  });

  it('has no purple surfaces (hue 255 to 330 degrees)', () => {
    for (const token of SURFACE_TOKENS) {
      const { hue, saturation } = hueAndSaturation(token);
      const purple = saturation > 0.1 && hue >= 255 && hue <= 330;
      expect(purple, `${token} at ${hue.toFixed(0)} degrees`).toBe(false);
    }
  });

  it('keeps the environment tokens cool blue and teal (hue 190 to 240 degrees)', () => {
    for (const token of ['ink-night', 'night-navy', 'dusk-teal', 'stone-blue', 'mist'] as const) {
      const { hue } = hueAndSaturation(token);
      expect(hue, token).toBeGreaterThanOrEqual(190);
      expect(hue, token).toBeLessThanOrEqual(240);
    }
  });

  it('keeps moonlight for lights only', () => {
    expect(LIGHT_ONLY_TOKENS).toEqual(['moonlight']);
    expect(SURFACE_TOKENS).not.toContain('moonlight');
    expect(SURFACE_TOKENS).toHaveLength(PALETTE_TOKENS.length - LIGHT_ONLY_TOKENS.length);
    // Materials never snap to a light color, even an exact match.
    expect(nearestToken(paletteHex('moonlight'))).not.toBe('moonlight');
  });

  it('paletteHex and paletteColor round trip to the sRGB hex', () => {
    expect(paletteHex('pumpkin')).toBe(0xf28c28);
    for (const token of PALETTE_TOKENS) {
      expect('#' + paletteColor(token).getHexString().toUpperCase()).toBe(PALETTE[token]);
    }
  });

  it('paletteColor returns a new Color each call', () => {
    expect(paletteColor('ink')).not.toBe(paletteColor('ink'));
  });

  it('nearestToken picks obvious matches', () => {
    expect(nearestToken(0x000000)).toBe('ink');
    expect(nearestToken(0xffffff)).toBe('bone');
    expect(nearestToken('#ff8000')).toBe('pumpkin');
    expect(nearestToken(0xffdd88)).toBe('candle');
    expect(nearestToken(0x00ff00)).toBe('slime');
    expect(nearestToken(0xff0000)).toBe('blood-candy');
    expect(nearestToken(new Color(0x1e495b))).toBe('dusk-teal');
    expect(nearestToken(0x4b5b6f)).toBe('stone-blue');
    expect(nearestToken(0xa0b4c8)).toBe('mist');
    // The old purple palette now lands on cool tokens.
    expect(nearestToken(0x3b2558)).toBe('night-navy');
  });

  /** **Validates: Requirements 2** (colors come only from palette tokens) */
  it('property: the nearest token for any color is a surface palette token', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffff }), (hex) => {
        expect(SURFACE_TOKENS).toContain(nearestToken(hex));
      }),
    );
  });

  /** **Validates: Requirements 2** */
  it('property: every surface palette color maps to its own token, as hex or as Color', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SURFACE_TOKENS), (token) => {
        expect(nearestToken(paletteHex(token))).toBe(token);
        expect(nearestToken(paletteColor(token))).toBe(token);
      }),
    );
  });
});
