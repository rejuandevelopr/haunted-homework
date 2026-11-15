import { BloomEffect, ToneMappingEffect, VignetteEffect, type Effect } from 'postprocessing';
import type { Camera, Texture } from 'three';
import { InkOutlineEffect } from './InkOutlineEffect';
import { PaletteGradeEffect } from './PaletteGradeEffect';
import { DEFAULT_POST_SETTINGS, POST_EFFECT_ORDER, type PostSettings } from './postSettings';

export interface PostEffects {
  outline: InkOutlineEffect;
  bloom: BloomEffect;
  colorGrade: PaletteGradeEffect;
  vignette: VignetteEffect;
  toneMapping: ToneMappingEffect;
}

/** Builds the post effects. Needs no WebGL context, so it is unit testable. */
export function createPostEffects(
  normalBuffer: Texture,
  settings: PostSettings = DEFAULT_POST_SETTINGS,
  camera: Camera | null = null,
): PostEffects {
  return {
    outline: new InkOutlineEffect(normalBuffer, settings.outline, camera),
    bloom: new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: settings.bloom.luminanceThreshold,
      luminanceSmoothing: settings.bloom.luminanceSmoothing,
      intensity: settings.bloom.intensity,
      radius: settings.bloom.radius,
    }),
    colorGrade: new PaletteGradeEffect(settings.colorGrade),
    vignette: new VignetteEffect({
      offset: settings.vignette.offset,
      darkness: settings.vignette.darkness,
    }),
    toneMapping: new ToneMappingEffect({ mode: settings.toneMapping.mode }),
  };
}

/** The effects as a list in `POST_EFFECT_ORDER`, ready for one EffectPass. */
export function orderedPostEffects(effects: PostEffects): Effect[] {
  return POST_EFFECT_ORDER.map((key) => effects[key]);
}
