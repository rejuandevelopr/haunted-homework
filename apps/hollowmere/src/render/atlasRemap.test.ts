import { describe, expect, it } from 'vitest';
import { getKitEntry, listKitKeys } from '../level/kitRegistry';
import {
  ATLAS_REMAP_MAX,
  ATLAS_REMAPS,
  ENVIRONMENT_TOKENS,
  atlasRemapUniforms,
  remapAtlasColor,
  type AtlasRemapKey,
} from './atlasRemap';
import { paletteColor } from './palette';

const keys = Object.keys(ATLAS_REMAPS) as AtlasRemapKey[];

describe('atlas remap tables', () => {
  /** **Validates: Requirements 2** (colors only from palette tokens; no pink, brown-red or green surfaces) */
  it('only map to environment palette tokens', () => {
    for (const key of keys) {
      for (const entry of ATLAS_REMAPS[key]) {
        expect(ENVIRONMENT_TOKENS).toContain(entry.to);
      }
    }
  });

  it('fit the shader and every source maps to itself', () => {
    for (const key of keys) {
      const table = ATLAS_REMAPS[key];
      expect(table.length).toBeLessThanOrEqual(ATLAS_REMAP_MAX);
      for (const entry of table) expect(remapAtlasColor(key, entry.from)).toBe(entry);
    }
  });

  it('turns the atlas browns, greens and lavenders the brief calls out into stone, wood and iron', () => {
    expect(remapAtlasColor('timber-wall', '#cc8665').to).toBe('stone-blue'); // plaster and planks
    expect(remapAtlasColor('timber-wall', '#86503e').to).toBe('night-navy'); // beams
    expect(remapAtlasColor('roof', '#46a186').to).toBe('stone-blue'); // green tiles
    expect(remapAtlasColor('iron', '#3ea77a').to).toBe('ink-night'); // green fence bars
    expect(remapAtlasColor('stone', '#a2a8ca').to).toBe('stone-blue'); // lavender cobbles
    // Colors between swatches (atlas gradients, texture filtering) go to the nearest source.
    expect(remapAtlasColor('timber-wall', '#c4805f').to).toBe('stone-blue');
  });

  it('makes jack o lantern faces and lantern glass glow, and nothing else', () => {
    expect(remapAtlasColor('pumpkin', '#2f2f2f')).toMatchObject({ to: 'candle', glow: expect.any(Number) });
    expect(remapAtlasColor('lantern', '#fcc75e').glow).toBeGreaterThan(1.5);
    expect(remapAtlasColor('lantern', '#f37f37').glow).toBeGreaterThan(1.5);
    for (const key of keys) {
      for (const entry of ATLAS_REMAPS[key]) {
        const glow = (entry as { glow?: number }).glow ?? 0;
        if (glow > 0) expect(['candle', 'pumpkin']).toContain(entry.to);
      }
    }
  });

  it('builds shared uniforms with linear target colors', () => {
    const uniforms = atlasRemapUniforms('pumpkin');
    expect(atlasRemapUniforms('pumpkin')).toBe(uniforms);
    expect(uniforms.hlkRemapFrom.value).toHaveLength(ATLAS_REMAP_MAX);
    expect(uniforms.hlkRemapCount.value).toBe(ATLAS_REMAPS.pumpkin.length);
    const pumpkin = paletteColor('pumpkin');
    expect(uniforms.hlkRemapTo.value[0]!.x).toBeCloseTo(pumpkin.r);
    expect(uniforms.hlkRemapTo.value[0]!.w).toBe(0);
  });

  it('covers every static scenery kit with a table', () => {
    for (const key of listKitKeys()) {
      const entry = getKitEntry(key);
      if (entry.category === 'character' || entry.category === 'animation') continue;
      expect(entry.remap, key).toBeDefined();
    }
  });
});
