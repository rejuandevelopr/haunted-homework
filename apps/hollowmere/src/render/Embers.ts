import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Points,
  ShaderMaterial,
  Uniform,
  Vector2,
  type Vector3,
} from 'three';
import { paletteColor } from './palette';

/**
 * Slow floating embers around the lanterns (art-style.md, Sky and atmosphere:
 * floating particles everywhere). One Points draw. Every ember loops forever on
 * the GPU: it rises from below the flame, drifts, and fades in and out, so the CPU
 * only advances one time uniform per frame (allocation free).
 *
 * Embers are flat comic dots in pumpkin cooling from candle, bright enough to bloom.
 * They are drawn after the normal pass (Renderer `overlay`), so they never get ink lines.
 */
export interface EmberSettings {
  /** Embers per lantern. */
  perAnchor: number;
  /** Horizontal spread around a lantern, in meters. */
  radius: number;
  /** How far an ember rises over its life, in meters. */
  rise: number;
  /** Life length range in seconds (slow: several seconds per loop). */
  lifeMin: number;
  lifeMax: number;
  /** Ember diameter in meters. */
  size: number;
  /** Side to side drift amplitude in meters. */
  drift: number;
  /** HDR multiplier of the ember color, above 1 so bloom picks it up. */
  glow: number;
  /** View distance (m) where embers start and finish fading out. */
  fadeStart: number;
  fadeEnd: number;
}

export const DEFAULT_EMBERS: Readonly<EmberSettings> = {
  perAnchor: 22,
  radius: 2.2,
  rise: 3.2,
  lifeMin: 7,
  lifeMax: 13,
  size: 0.045,
  drift: 0.35,
  glow: 2.2,
  fadeStart: 18,
  fadeEnd: 32,
};

const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uRise;
uniform float uDrift;
uniform float uSize;
uniform float uPixelsPerMeter;
uniform vec2 uFade;
attribute vec4 aSeed;
varying float vAlpha;
varying float vHeat;

void main() {
  // aSeed: x phase (0..1), y loops per second, z drift scale, w size scale.
  float life = fract( uTime * aSeed.y + aSeed.x );
  vec3 p = position;
  p.y += life * uRise;
  float t = uTime + aSeed.x * 40.0;
  p.x += sin( t * 0.63 ) * uDrift * aSeed.z;
  p.z += cos( t * 0.47 ) * uDrift * aSeed.z;
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * mv;
  float depth = max( -mv.z, 0.01 );
  float lifeFade = smoothstep( 0.0, 0.15, life ) * ( 1.0 - smoothstep( 0.55, 1.0, life ) );
  vAlpha = lifeFade * ( 1.0 - smoothstep( uFade.x, uFade.y, depth ) );
  vHeat = 1.0 - life;
  gl_PointSize = clamp( uSize * aSeed.w * uPixelsPerMeter / depth, 1.5, 14.0 );
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uCool;
uniform float uGlow;
varying float vAlpha;
varying float vHeat;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length( c );
  if ( r > 0.5 ) discard;
  // Flat dot with a hard rim, like a comic spark.
  float spark = 1.0 - smoothstep( 0.38, 0.5, r );
  vec3 color = mix( uCool, uHot, vHeat ) * uGlow;
  gl_FragColor = vec4( color * spark * vAlpha, 1.0 );
}
`;

/** Deterministic random numbers (mulberry32), so the embers look the same every load. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Embers extends Points<BufferGeometry, ShaderMaterial> {
  private readonly time: Uniform<number>;
  private readonly pixelsPerMeter: Uniform<number>;

  constructor(anchors: readonly Vector3[], settings: EmberSettings = DEFAULT_EMBERS) {
    const count = anchors.length * settings.perAnchor;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    const random = rng(4711);
    let i = 0;
    for (const anchor of anchors) {
      for (let k = 0; k < settings.perAnchor; k += 1, i += 1) {
        const angle = random() * Math.PI * 2;
        const r = Math.sqrt(random()) * settings.radius;
        positions[i * 3] = anchor.x + Math.cos(angle) * r;
        // Start a little below the flame, so embers rise past it.
        positions[i * 3 + 1] = anchor.y - 1.2 + random() * 0.8;
        positions[i * 3 + 2] = anchor.z + Math.sin(angle) * r;
        const life = settings.lifeMin + random() * (settings.lifeMax - settings.lifeMin);
        seeds[i * 4] = random();
        seeds[i * 4 + 1] = 1 / life;
        seeds[i * 4 + 2] = 0.4 + random() * 0.6;
        seeds[i * 4 + 3] = 0.6 + random() * 0.8;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new BufferAttribute(seeds, 4));

    const time = new Uniform(0);
    const pixelsPerMeter = new Uniform(1000);
    const material = new ShaderMaterial({
      name: 'embers',
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: time,
        uRise: new Uniform(settings.rise),
        uDrift: new Uniform(settings.drift),
        uSize: new Uniform(settings.size),
        uPixelsPerMeter: pixelsPerMeter,
        uFade: new Uniform(new Vector2(settings.fadeStart, settings.fadeEnd)),
        uHot: new Uniform(paletteColor('candle')),
        uCool: new Uniform(paletteColor('pumpkin')),
        uGlow: new Uniform(settings.glow),
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    super(geometry, material);
    this.name = 'embers';
    // Embers move on the GPU, so the static bounds would cull them wrongly.
    this.frustumCulled = false;
    this.time = time;
    this.pixelsPerMeter = pixelsPerMeter;
  }

  /** Number of embers. */
  get count(): number {
    return this.geometry.getAttribute('position').count;
  }

  /** Sets the clock in seconds. Allocation free. */
  update(elapsedSeconds: number): void {
    this.time.value = elapsedSeconds;
  }

  /** Call on resize: drawing buffer height in pixels and the camera's vertical field of view in degrees. */
  setResolution(bufferHeight: number, fovDeg: number): void {
    this.pixelsPerMeter.value = bufferHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }
}
