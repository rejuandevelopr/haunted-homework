import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Uniform, Vector2, Vector3, type Camera, type Color, type Texture } from 'three';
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
 * Pixels with alpha below 0.5 belong to the first person viewmodel, which has its own
 * inverted hull outline: they get no line. The output alpha is 1 again.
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
uniform vec3 viewUp;
uniform vec2 groundFadeRange;
uniform float groundNormalMin;
uniform float groundDepthThreshold;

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
  vec3 nl = inkNormal(uv - dx);
  vec3 nr = inkNormal(uv + dx);
  vec3 nd = inkNormal(uv - dy);
  vec3 nu = inkNormal(uv + dy);
  float creaseX = max(1.0 - dot(nc, nl), 1.0 - dot(nc, nr));
  float creaseY = max(1.0 - dot(nc, nd), 1.0 - dot(nc, nu));
  float normalEdge = max(creaseX, creaseY);

  // Ground creases (any tap facing up: stone tops, bevels) fade earlier than walls.
  float upMax = max(max(dot(nc, viewUp), max(dot(nl, viewUp), dot(nr, viewUp))), max(dot(nd, viewUp), dot(nu, viewUp)));
  float inkGround = smoothstep(groundNormalMin - 0.05, groundNormalMin, upMax);

  // Fade by the nearest tap so the near side of a silhouette against the sky keeps its line.
  float nearest = min(zc, min(min(zl, zr), min(zd, zu)));

  // Detail fade: far away, crease lines fade out and only large depth steps keep a
  // line, so pixel sized cobblestone gaps do not flicker while silhouettes stay.
  float inkFar = smoothstep(detailFadeRange.x, detailFadeRange.y, nearest);
  float groundFar = smoothstep(groundFadeRange.x, groundFadeRange.y, nearest) * inkGround;
  float detailT = mix(depthThreshold, depthThresholdFar, inkFar);
  float depthT = mix(detailT, max(detailT, groundDepthThreshold), groundFar);

  // Soft thresholds keep the line edges from stair stepping.
  float edge = max(
    smoothstep(depthT, depthT * 2.0, depthEdge),
    smoothstep(normalThreshold, normalThreshold * 1.5, normalEdge) * (1.0 - inkFar) * (1.0 - groundFar)
  );
  edge *= 1.0 - smoothstep(fadeRange.x, fadeRange.y, nearest);
  // Viewmodel mask: the first person weapon writes alpha 0 (toonMaterials.ts VIEWMODEL_MASK_GLSL).
  // Depth and normals here are the street's, so no street line may cross the weapon.
  edge *= step(0.5, inputColor.a);

  outputColor = vec4(mix(inputColor.rgb, inkColor, edge), 1.0);
}
`;

export class InkOutlineEffect extends Effect {
  private readonly radiusUniform: Uniform<number>;
  private readonly viewUpUniform: Uniform<Vector3>;
  private readonly referencePx: number;
  private readonly referenceHeight: number;
  private camera: Camera | null;

  /**
   * @param normalBuffer View space normals packed to RGB, for example `NormalPass.texture`.
   * @param camera The scene camera. Its view matrix turns world up into view space
   *   for the ground crease fade. Without one, world up is taken as view up.
   */
  constructor(normalBuffer: Texture, settings: OutlineSettings = DEFAULT_POST_SETTINGS.outline, camera: Camera | null = null) {
    const radiusUniform = new Uniform(outlineThicknessPx(settings.referenceHeight, settings.thicknessPx, settings.referenceHeight) / 2);
    const viewUpUniform = new Uniform(new Vector3(0, 1, 0));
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
        ['viewUp', viewUpUniform],
        ['groundFadeRange', new Uniform(new Vector2(settings.groundFadeStart, settings.groundFadeEnd))],
        ['groundNormalMin', new Uniform(settings.groundNormalMin)],
        ['groundDepthThreshold', new Uniform(settings.groundDepthThreshold)],
      ]),
    });
    this.radiusUniform = radiusUniform;
    this.viewUpUniform = viewUpUniform;
    this.referencePx = settings.thicknessPx;
    this.referenceHeight = settings.referenceHeight;
    this.camera = camera;
  }

  /** Set by an EffectPass when its camera changes. */
  override set mainCamera(camera: Camera) {
    this.camera = camera;
  }

  /** World up in view space, as used by the ground crease fade. */
  get viewUp(): Vector3 {
    return this.viewUpUniform.value;
  }

  /** Called by the EffectPass every frame, after the scene pass updated the view matrix. Allocation free. */
  override update(): void {
    if (this.camera) this.viewUpUniform.value.set(0, 1, 0).transformDirection(this.camera.matrixWorldInverse);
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
