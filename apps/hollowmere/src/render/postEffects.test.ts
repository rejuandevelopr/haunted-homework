import { describe, expect, it } from 'vitest';
import {
  BloomEffect,
  EffectAttribute,
  EffectPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { PerspectiveCamera, Texture, type ShaderMaterial } from 'three';
import { InkOutlineEffect } from './InkOutlineEffect';
import { PaletteGradeEffect } from './PaletteGradeEffect';
import { paletteColor } from './palette';
import { createPostEffects, orderedPostEffects } from './postEffects';
import { DEFAULT_POST_SETTINGS } from './postSettings';

describe('createPostEffects', () => {
  const normals = new Texture();
  const effects = createPostEffects(normals);

  it('lists the effects in design order', () => {
    const ordered = orderedPostEffects(effects);
    expect(ordered).toHaveLength(5);
    expect(ordered[0]).toBeInstanceOf(InkOutlineEffect);
    expect(ordered[1]).toBeInstanceOf(BloomEffect);
    expect(ordered[2]).toBeInstanceOf(PaletteGradeEffect);
    expect(ordered[3]).toBeInstanceOf(VignetteEffect);
    expect(ordered[4]).toBeInstanceOf(ToneMappingEffect);
  });

  it('keeps the outline first even after EffectPass sorts by attributes', () => {
    // EffectPass stable sorts effects by attributes, highest first. Only the outline
    // reads depth, so it stays first and the rest keep their order.
    const ordered = orderedPostEffects(effects);
    const sorted = [...ordered].sort((a, b) => b.getAttributes() - a.getAttributes());
    expect(sorted).toEqual(ordered);
    expect(effects.outline.getAttributes()).toBe(EffectAttribute.DEPTH);
  });

  it('merges into one EffectPass shader that runs the effects in design order', () => {
    const pass = new EffectPass(new PerspectiveCamera(), ...orderedPostEffects(createPostEffects(new Texture())));
    pass.recompile();
    const material = pass.fullscreenMaterial as ShaderMaterial;
    const shader = material.fragmentShader;
    // integrateEffect names each effect e0..e4 in list order.
    const calls = [...shader.matchAll(/\b(e\d)MainImage\(color0/g)].map((m) => m[1]);
    expect(calls).toEqual(['e0', 'e1', 'e2', 'e3', 'e4']);
    // The outline (e0) gets the depth sample and its own prefixed uniforms.
    expect(shader).toContain('e0MainImage(color0, UV, depth, color1)');
    expect(material.uniforms['e0NormalBuffer']).toBeDefined();
    expect(material.uniforms['e2ShadowTint']).toBeDefined();
  });

  it('applies the settings', () => {
    expect(effects.bloom.luminanceMaterial.threshold).toBe(DEFAULT_POST_SETTINGS.bloom.luminanceThreshold);
    expect(effects.bloom.intensity).toBe(DEFAULT_POST_SETTINGS.bloom.intensity);
    expect(effects.toneMapping.mode).toBe(ToneMappingMode.NEUTRAL);
    expect(effects.vignette.darkness).toBe(DEFAULT_POST_SETTINGS.vignette.darkness);
  });
});

describe('InkOutlineEffect', () => {
  it('draws in the ink palette color', () => {
    const outline = new InkOutlineEffect(new Texture());
    expect(outline.inkColor.equals(paletteColor('ink'))).toBe(true);
  });

  it('is 2 px at 1080p and scales with the drawing buffer height', () => {
    const outline = new InkOutlineEffect(new Texture());
    expect(outline.thicknessPx).toBe(2);
    outline.setSize(3840, 2160);
    expect(outline.thicknessPx).toBe(4);
    outline.setSize(1280, 720);
    expect(outline.thicknessPx).toBeCloseTo(1.3333, 3);
    outline.setSize(1920, 1080);
    expect(outline.thicknessPx).toBe(2);
  });

  it('reads the normal buffer it was given', () => {
    const normals = new Texture();
    const outline = new InkOutlineEffect(normals);
    expect(outline.uniforms.get('normalBuffer')?.value).toBe(normals);
  });
});

describe('PaletteGradeEffect', () => {
  it('tints toward the configured palette tokens', () => {
    const grade = new PaletteGradeEffect({ shadowTint: 'night-deep', highlightTint: 'pumpkin', strength: 0.3 });
    expect(grade.shadowTint.equals(paletteColor('night-deep'))).toBe(true);
    expect(grade.highlightTint.equals(paletteColor('pumpkin'))).toBe(true);
    expect(grade.strength).toBe(0.3);
  });
});
