import { BackSide, Mesh, ShaderMaterial, SphereGeometry, type Camera, type Vector3 } from 'three';
import { DEFAULT_SKY_SETTINGS, createSkyUniforms, type SkySettings, type SkyUniforms } from './skySettings';

const vertexShader = /* glsl */ `
varying vec3 vDirection;

void main() {
  // The dome is never rotated, so the local position is the world view direction.
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Painted sky: a horizon band and the zenith, a big moon with a soft halo, a sun
 * with a two ring glow for the sunrise, and two octave value noise clouds stepped
 * into hard bands (toon look), drifting over time. Band edges get about one pixel
 * of antialiasing, nothing more. `TimeOfDay` drives the colors and both discs.
 */
const fragmentShader = /* glsl */ `
uniform vec3 zenithColor;
uniform vec3 horizonColor;
uniform vec3 cloudLowColor;
uniform vec3 cloudHighColor;
uniform vec3 moonColor;
uniform vec3 haloColor;
uniform vec3 sunColor;
uniform vec3 sunGlowColor;
uniform vec3 moonDirection;
uniform float moonRadius;
uniform float haloRadius;
uniform float haloStrength;
uniform float moonVisibility;
uniform vec3 sunDirection;
uniform float sunRadius;
uniform float sunGlowRadius;
uniform float sunGlowStrength;
uniform float sunVisibility;
uniform float discBrightness;
uniform float horizonHeight;
uniform vec2 cloudThresholds;
uniform float cloudScale;
uniform vec2 cloudDrift;
uniform float time;

varying vec3 vDirection;

// Sine free hash (Dave Hoskins), stable on every GPU.
float skyHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = skyHash(i);
  float b = skyHash(i + vec2(1.0, 0.0));
  float c = skyHash(i + vec2(0.0, 1.0));
  float d = skyHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Two octaves. The detail octave drifts faster so the clouds slowly change shape.
float skyFbm(vec2 p, vec2 drift) {
  return 0.65 * skyNoise(p + drift) + 0.35 * skyNoise(p * 2.03 + drift * 1.7 + vec2(17.1, 5.7));
}

// A hard step with about one pixel of smoothing.
float skyBand(float value, float threshold) {
  float w = max(fwidth(value), 1e-4);
  return smoothstep(threshold - w, threshold + w, value);
}

void main() {
  vec3 dir = normalize(vDirection);
  float up = dir.y;

  vec3 color = mix(horizonColor, zenithColor, skyBand(up, horizonHeight));
  // Discs never show below the horizon line.
  float aboveHorizon = skyBand(up, 0.0);

  // Sun glow: two hard rings (outer half strength), visible even while the sun is still below the horizon.
  float sunAngle = acos(clamp(dot(dir, sunDirection), -1.0, 1.0));
  float glow = 0.5 * (1.0 - skyBand(sunAngle, sunGlowRadius)) + 0.5 * (1.0 - skyBand(sunAngle, sunGlowRadius * 0.5));
  color = mix(color, sunGlowColor, glow * sunGlowStrength * sunVisibility);

  float moonAngle = acos(clamp(dot(dir, moonDirection), -1.0, 1.0));
  float halo = haloStrength * moonVisibility * (1.0 - smoothstep(moonRadius, haloRadius, moonAngle));
  color = mix(color, haloColor, halo);
  float moonDisc = moonVisibility * aboveHorizon * (1.0 - skyBand(moonAngle, moonRadius));
  color = mix(color, moonColor * discBrightness, moonDisc);

  float sunDisc = sunVisibility * aboveHorizon * (1.0 - skyBand(sunAngle, sunRadius));
  color = mix(color, sunColor * discBrightness, sunDisc);

  // Flat cloud layer above the street: clouds bunch up toward the horizon.
  vec2 cloudUv = dir.xz / (max(up, 0.0) + 0.12) * cloudScale;
  float density = skyFbm(cloudUv, cloudDrift * time) * smoothstep(0.0, 0.25, up);
  // Thin clouds pass behind the moon and sun, thick clouds in front of them.
  float disc = max(moonDisc, sunDisc);
  color = mix(color, cloudLowColor, skyBand(density, cloudThresholds.x) * (1.0 - disc));
  color = mix(color, cloudHighColor, skyBand(density, cloudThresholds.y));

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Draw before everything else in the opaque list. */
export const SKY_RENDER_ORDER = -1000;

/**
 * The sky dome. A unit sphere seen from the inside that follows the camera and is
 * scaled to just inside the far plane right before it draws.
 *
 * How it fits the post stack:
 * - No depth write and no depth test, so the depth buffer keeps its clear value
 *   behind the sky. The ink outline sees the sky as "far", exactly like an empty
 *   background, so silhouettes against the sky keep their line and the sky itself
 *   gets none.
 * - The NormalPass swaps in a front side MeshNormalMaterial. Seen from inside the
 *   dome those faces are back facing and culled, so the normal buffer keeps its
 *   flat clear normal and no crease lines appear on the clouds.
 * - `fog: false`, so the fog never tints the painted sky.
 */
export class Sky extends Mesh<SphereGeometry, ShaderMaterial> {
  readonly uniforms: SkyUniforms;
  private readonly farFraction: number;

  constructor(settings: SkySettings = DEFAULT_SKY_SETTINGS) {
    const uniforms = createSkyUniforms(settings);
    const material = new ShaderMaterial({
      name: 'sky-dome',
      uniforms,
      vertexShader,
      fragmentShader,
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      lights: false,
    });
    super(new SphereGeometry(1, 48, 24), material);
    this.name = 'sky';
    this.uniforms = uniforms;
    this.farFraction = settings.farFraction;
    this.renderOrder = SKY_RENDER_ORDER;
    this.frustumCulled = false;
    this.castShadow = false;
    this.receiveShadow = false;
    this.onBeforeRender = (_renderer, _scene, camera) => this.followCamera(camera);
  }

  /** Unit direction toward the moon. */
  get moonDirection(): Vector3 {
    return this.uniforms.moonDirection.value;
  }

  /** Unit direction toward the sun. */
  get sunDirection(): Vector3 {
    return this.uniforms.sunDirection.value;
  }

  /** Sets the cloud drift clock. Call once per frame. Allocation free. */
  update(elapsedSeconds: number): void {
    this.uniforms.time.value = elapsedSeconds;
  }

  /**
   * Centers the dome on the camera and sizes it just inside the far plane.
   * Called by three right before each draw (main pass and normal pass). Allocation free.
   */
  followCamera(camera: Camera): void {
    const far = 'far' in camera && typeof camera.far === 'number' && camera.far > 0 ? camera.far : 1000;
    this.position.setFromMatrixPosition(camera.matrixWorld);
    this.scale.setScalar(far * this.farFraction);
    this.updateMatrixWorld();
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
