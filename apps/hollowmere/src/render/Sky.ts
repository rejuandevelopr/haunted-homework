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
 * Painted sky: a soft blend from the horizon band to the zenith, a big moon with
 * flat crater patches and a soft two part halo, a sun with a two ring glow for the
 * sunrise, and two octave value noise clouds in two soft, partly see through mist
 * bands, lit toward the halo color near the moon and drifting over time. The disc
 * and crater edges stay hard (about one pixel of antialiasing) for the toon look.
 * `TimeOfDay` drives the colors and both discs.
 */
const fragmentShader = /* glsl */ `
uniform vec3 zenithColor;
uniform vec3 horizonColor;
uniform vec3 cloudLowColor;
uniform vec3 cloudHighColor;
uniform vec3 moonColor;
uniform vec3 craterColor;
uniform vec3 haloColor;
uniform vec3 sunColor;
uniform vec3 sunGlowColor;
uniform vec3 moonDirection;
uniform float moonRadius;
uniform float haloRadius;
uniform float haloStrength;
uniform float craterStrength;
uniform float cloudMoonGlow;
uniform float moonFogGlow;
uniform float moonFogGlowPower;
uniform float moonVisibility;
uniform vec3 sunDirection;
uniform float sunRadius;
uniform float sunGlowRadius;
uniform float sunGlowStrength;
uniform float sunVisibility;
uniform float discBrightness;
uniform float horizonHeight;
uniform float horizonSoftness;
uniform vec2 cloudThresholds;
uniform float cloudSoftness;
uniform vec2 cloudOpacity;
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

// A soft step of half width 'softness' (never sharper than one pixel).
float skySoftBand(float value, float threshold, float softness) {
  float w = max(softness, max(fwidth(value), 1e-4));
  return smoothstep(threshold - w, threshold + w, value);
}

// One flat crater patch: 1 inside the circle at 'center' with radius 'radius', hard edge.
float skyCrater(vec2 p, vec2 center, float radius) {
  return 1.0 - skyBand(length(p - center), radius);
}

// Crater patches on the disc, in disc units (the rim is at length 1). Upper left
// maria and a few small craters, like the moon in street.jpg.
float skyCraters(vec2 p) {
  // Two irregular maria, each a cluster of overlapping circles.
  float c = skyCrater(p, vec2(-0.38, 0.22), 0.26);
  c = max(c, skyCrater(p, vec2(-0.14, 0.42), 0.18));
  c = max(c, skyCrater(p, vec2(-0.52, -0.06), 0.15));
  c = max(c, skyCrater(p, vec2(0.3, -0.12), 0.2));
  c = max(c, skyCrater(p, vec2(0.12, -0.36), 0.14));
  // A few small round craters.
  c = max(c, skyCrater(p, vec2(0.42, 0.42), 0.09));
  c = max(c, skyCrater(p, vec2(-0.2, -0.56), 0.08));
  c = max(c, skyCrater(p, vec2(0.66, 0.08), 0.06));
  return c;
}

void main() {
  vec3 dir = normalize(vDirection);
  float up = dir.y;

  float zenithWeight = skySoftBand(up, horizonHeight, horizonSoftness);
  // Moonlit mist: the horizon band under the moon leans toward the halo color, the
  // same glow the fog gets (toonMaterials.ts), so far houses melt into the sky.
  float mistGlow = moonFogGlow * pow(max(dot(dir, moonDirection), 0.0), moonFogGlowPower);
  vec3 horizon = mix(horizonColor, haloColor, mistGlow);
  vec3 color = mix(horizon, zenithColor, zenithWeight);
  // Discs never show below the horizon line.
  float aboveHorizon = skyBand(up, 0.0);

  // Sun glow: two hard rings (outer half strength), visible even while the sun is still below the horizon.
  float sunAngle = acos(clamp(dot(dir, sunDirection), -1.0, 1.0));
  float glow = 0.5 * (1.0 - skyBand(sunAngle, sunGlowRadius)) + 0.5 * (1.0 - skyBand(sunAngle, sunGlowRadius * 0.5));
  color = mix(color, sunGlowColor, glow * sunGlowStrength * sunVisibility);

  float moonAngle = acos(clamp(dot(dir, moonDirection), -1.0, 1.0));
  // Soft halo: a bright glow hugging the disc plus a wide, faint falloff.
  float haloNear = 1.0 - smoothstep(moonRadius, moonRadius * 2.0, moonAngle);
  float haloFar = 1.0 - smoothstep(moonRadius, haloRadius, moonAngle);
  float haloShape = 0.55 * haloNear + 0.45 * haloFar * haloFar;
  float halo = haloStrength * moonVisibility * haloShape;
  color = mix(color, haloColor, halo);
  float moonDisc = moonVisibility * aboveHorizon * (1.0 - skyBand(moonAngle, moonRadius));
  // Disc coordinates: project onto the plane facing the moon, 1 at the rim.
  vec3 moonRight = normalize(cross(moonDirection, vec3(0.0, 1.0, 0.0)));
  vec3 moonUp = cross(moonRight, moonDirection);
  vec2 moonUv = vec2(dot(dir, moonRight), dot(dir, moonUp)) / sin(moonRadius);
  vec3 moonFace = mix(moonColor * discBrightness, craterColor, craterStrength * skyCraters(moonUv));
  color = mix(color, moonFace, moonDisc);

  float sunDisc = sunVisibility * aboveHorizon * (1.0 - skyBand(sunAngle, sunRadius));
  color = mix(color, sunColor * discBrightness, sunDisc);

  // Flat cloud layer above the street: clouds bunch up toward the horizon.
  vec2 cloudUv = dir.xz / (max(up, 0.0) + 0.12) * cloudScale;
  float density = skyFbm(cloudUv, cloudDrift * time) * smoothstep(0.0, 0.25, up);
  // Near the moon the cloud tops catch its light and lean toward the halo color.
  float moonLit = cloudMoonGlow * moonVisibility * haloShape;
  vec3 lowColor = mix(cloudLowColor, haloColor, moonLit * 0.5);
  vec3 highColor = mix(cloudHighColor, haloColor, moonLit);
  // Soft, partly see through mist banks. Thin clouds pass behind the moon and sun,
  // thick clouds drift in front of them.
  float disc = max(moonDisc, sunDisc);
  float thin = skySoftBand(density, cloudThresholds.x, cloudSoftness) * cloudOpacity.x;
  float thick = skySoftBand(density, cloudThresholds.y, cloudSoftness) * cloudOpacity.y;
  color = mix(color, lowColor, thin * (1.0 - disc));
  color = mix(color, highColor, thick);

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
