import { BlendFunction, Effect } from 'postprocessing';
import { Uniform, type Color } from 'three';
import { paletteColor } from './palette';
import { DEFAULT_POST_SETTINGS, type ColorGradeSettings } from './postSettings';

/**
 * Split tone grade toward the palette: dark tones lean toward one token, bright
 * tones toward another. The tint is normalized by its own luminance, so it shifts
 * hue without changing brightness much.
 */
const fragmentShader = /* glsl */ `
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float strength;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float lum = luminance(inputColor.rgb);
  vec3 tone = mix(shadowTint, highlightTint, smoothstep(0.0, 0.5, lum));
  vec3 tinted = inputColor.rgb * tone / max(luminance(tone), 1e-4);
  outputColor = vec4(mix(inputColor.rgb, tinted, strength), inputColor.a);
}
`;

export class PaletteGradeEffect extends Effect {
  constructor(settings: ColorGradeSettings = DEFAULT_POST_SETTINGS.colorGrade) {
    super('PaletteGradeEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['shadowTint', new Uniform(paletteColor(settings.shadowTint))],
        ['highlightTint', new Uniform(paletteColor(settings.highlightTint))],
        ['strength', new Uniform(settings.strength)],
      ]),
    });
  }

  get shadowTint(): Color {
    return this.uniforms.get('shadowTint')?.value as Color;
  }

  get highlightTint(): Color {
    return this.uniforms.get('highlightTint')?.value as Color;
  }

  get strength(): number {
    return this.uniforms.get('strength')?.value as number;
  }
}
