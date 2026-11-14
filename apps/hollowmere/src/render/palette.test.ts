import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Color } from 'three';
import {
  LIGHT_ONLY_TOKENS,
  PALETTE,
  PALETTE_TOKENS,
  SURFACE_TOKENS,
  nearestToken,
  paletteColor,
  paletteHex,
} from './palette';

describe('palette', () => {
  it('holds exactly the art-style.md tokens', () => {
    expect(PALETTE).toEqual({
      'night-deep': '#1E1430',
      'night-purple': '#3B2558',
      'dusk-plum': '#6B3E6E',
      pumpkin: '#F28C28',
      candle: '#FFD27A',
      bone: '#EDE3CF',
      moonlight: '#DCD4F2',
      slime: '#8BD448',
      'blood-candy': '#D9344A',
      ink: '#141014',
    });
    expect(PALETTE_TOKENS).toHaveLength(10);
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
    expect(nearestToken(new Color(0x3a2457))).toBe('night-purple');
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
