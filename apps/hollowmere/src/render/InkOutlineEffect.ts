import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Uniform, Vector2, type Color, type Texture } from 'three';
import { paletteColor } from './palette';
import { DEFAULT_POST_SETTINGS, outlineThicknessPx, type OutlineSettings } from './postSettings';

/**
 * Screen space ink lines from depth and normals.
 *
 * Depth: the second difference of 1/z. 1/z is linear across any plane in screen
 * space, so it is zero on flat surfaces at every viewing angle (no false lines on
 * the street at grazing angles) and spikes at silhouettes and steps.
 * Normals: 1 - dot between the center normal and its four neighbours, for creases.
 *
 * The four taps sit half a line width away, so a silhouette (marked on both sides)
 * comes out one line width wide.
 *
 * `inkEdge.ts` holds a CPU copy of this math for tests. Keep the two in sync.
 */
const fragmentShader = /* glsl */ `
uniform sampler2D normalBuffer;
uniform vec3 inkColor;
uniform float sampleRadius;
uniform float depthThreshold;
uniform float normalThreshold;
uniform vec2 fadeRange;
uniform vec2 detailFadeRange;
uniform float depthThresholdFar;

float inkViewDistance(const in float d) {
  return max(-getViewZ(d), 1e-4);
}

vec3 inkNormal(const in vec2 coord) {
  return texture2D(normalBuffer, coord).xyz * 2.0 - 1.0;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec2 dx = vec2(texelSize.x * sampleRadius, 0.0);
  vec2 dy = vec2(0.0, texelSize.y * sampleRadius);

  float zc = inkViewDistance(depth);
  float zl = inkViewDistance(readDepth(uv - dx));
  float zr = inkViewDistance(readDepth(uv + dx));
  float zd = inkViewDistance(readDepth(uv - dy));
  float zu = inkViewDistance(readDepth(uv + dy));

  float wc = 1.0 / zc;
  float lapX = abs(1.0 / zl + 1.0 / zr - 2.0 * wc);
  float lapY = abs(1.0 / zd + 1.0 / zu - 2.0 * wc);
  float depthEdge = max(lapX, lapY) / wc;

  vec3 nc = inkNormal(uv);
  float creaseX = max(1.0 - dot(nc, inkNormal(uv - dx)), 1.0 - dot(nc, inkNormal(uv + dx)));
  float creaseY = max(1.0 - dot(nc, inkNormal(uv - dy)), 1.0 - dot(nc, inkNormal(uv + dy)));
  float normalEdge = max(creaseX, creaseY);

  // Fade by the nearest tap so the near side of a silhouette against the sky keeps its line.
  float nearest = min(zc, min(min(zl, zr), min(zd, zu)));

  // Detail fade: far away, crease lines fade out and only large depth steps keep a
  // line, so pixel sized cobblestone gaps do not flicker while silhouettes stay.
  float inkFar = smoothstep(detailFadeRange.x, detailFadeRange.y, nearest);
  float depthT = mix(depthThreshold, depthThresholdFar, inkFar);

  // Soft thresholds keep the line edges from stair stepping.
  float edge = max(
    smoothstep(depthT, depthT * 2.0, depthEdge),
    smoothstep(normalThreshold, normalThreshold * 1.5, normalEdge) * (1.0 - inkFar)
  );
  edge *= 1.0 - smoothstep(fadeRange.x, fadeRange.y, nearest);

  outputColor = vec4(mix(inputColor.rgb, inkColor, edge), inputColor.a);
}
`;

export class InkOutlineEffect extends Effect {
  private readonly radiusUniform: Uniform<number>;
  private readonly referencePx: number;
  private readonly referenceHeight: number;

  /**
   * @param normalBuffer View space normals packed to RGB, for example `NormalPass.texture`.
   */
  constructor(normalBuffer: Texture, settings: OutlineSettings = DEFAULT_POST_SETTINGS.outline) {
    const radiusUniform = new Uniform(outlineThicknessPx(settings.referenceHeight, settings.thicknessPx, settings.referenceHeight) / 2);
    super('InkOutlineEffect', fragmentShader, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['normalBuffer', new Uniform(normalBuffer)],
        ['inkColor', new Uniform(paletteColor('ink'))],
        ['sampleRadius', radiusUniform],
        ['depthThreshold', new Uniform(settings.depthThreshold)],
        ['normalThreshold', new Uniform(settings.normalThreshold)],
        ['fadeRange', new Uniform(new Vector2(settings.fadeStart, settings.fadeEnd))],
        ['detailFadeRange', new Uniform(new Vector2(settings.detailFadeStart, settings.detailFadeEnd))],
        ['depthThresholdFar', new Uniform(settings.depthThresholdFar)],
      ]),
    });
    this.radiusUniform = radiusUniform;
    this.referencePx = settings.thicknessPx;
    this.referenceHeight = settings.referenceHeight;
  }

  /** Current line width in drawing buffer pixels. */
  get thicknessPx(): number {
    return this.radiusUniform.value * 2;
  }

  /** The ink color (the `ink` palette token). */
  get inkColor(): Color {
    return this.uniforms.get('inkColor')?.value as Color;
  }

  /** Called by the composer with the drawing buffer size. */
  override setSize(width: number, height: number): void {
    super.setSize(width, height);
    this.radiusUniform.value = outlineThicknessPx(height, this.referencePx, this.referenceHeight) / 2;
  }
}
