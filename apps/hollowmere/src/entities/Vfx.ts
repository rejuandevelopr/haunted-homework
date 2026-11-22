// Comic VFX (design 5.11, requirements 7.2 and 19.5): one fixed pool of 256 flat sprites drawn by one
// instanced draw in the overlay scene (no ink edge pass, like `Embers`). A sprite is one of
//   candy  a wrapped sweet that flies out and falls,
//   smoke  a puffy cloud with an ink rim that grows and fades,
//   flash  a flat star of light that pops and fades.
// The shapes are drawn by the fragment shader with an ink rim, so there are no texture files.
//
// Emitting writes into free slots of typed arrays and `update` moves them, so nothing is created per
// frame. When the pool is full, a new sprite takes the slot after the last one that was given out.
import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Uniform,
} from 'three';
import { paletteColor, type PaletteToken } from '../render/palette';

/** Sprites in the pool. */
export const VFX_CAPACITY = 256;

/** Sprite kinds, as the shader reads them. */
export const VfxKind = { Candy: 0, Smoke: 1, Flash: 2 } as const;
export type VfxKind = (typeof VfxKind)[keyof typeof VfxKind];

/** Sprites a correct burst and a wrong puff take from the pool. */
export const CORRECT_BURST_SPRITES = 1 + 4 + 18;
export const WRONG_PUFF_SPRITES = 1 + 3;
/** Sprites one skeleton smoke puff takes from the pool. */
export const SMOKE_PUFF_SPRITES = 5;

/** Downward pull on candy, in m/s squared. */
const CANDY_GRAVITY = 9;
/** Candy keeps this share of its speed per second (air drag). */
const CANDY_DRAG = 0.55;

const CANDY_TOKENS: readonly PaletteToken[] = ['pumpkin', 'candle', 'slime', 'bone', 'mist'];

const VERTEX_SHADER = /* glsl */ `
attribute vec4 aPosSize;
attribute vec4 aColor;
attribute vec4 aMisc;
varying vec2 vP;
varying vec4 vColor;
varying vec4 vMisc;

void main() {
  // aPosSize: world x y z and the sprite size in meters. aMisc: kind, rotation, variant, glow.
  vP = position.xy * 2.0;
  vColor = aColor;
  vMisc = aMisc;
  vec4 mv = modelViewMatrix * vec4( aPosSize.xyz, 1.0 );
  float c = cos( aMisc.y );
  float s = sin( aMisc.y );
  vec2 q = position.xy * aPosSize.w;
  mv.xy += vec2( c * q.x - s * q.y, s * q.x + c * q.y );
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uInk;
varying vec2 vP;
varying vec4 vColor;
varying vec4 vMisc;

void main() {
  vec2 p = vP;
  float kind = vMisc.x;
  vec3 fill = vColor.rgb;
  float d;
  float rim;
  if ( kind < 0.5 ) {
    // Candy: a round sweet with a twisted wrapper at both ends (a bow tie).
    float body = length( p ) - 0.46;
    vec2 w = vec2( abs( p.x ), p.y );
    float wing = max( max( w.x - 0.95, abs( w.y ) - ( w.x - 0.25 ) * 0.7 ), 0.25 - w.x );
    d = min( body, wing );
    rim = 0.16;
    if ( length( p - vec2( -0.15, 0.16 ) ) < 0.1 ) fill = mix( fill, vec3( 1.0 ), 0.6 );
  } else if ( kind < 1.5 ) {
    // Smoke: a puffy cloud from five circles; the lower half is a shade darker (flat, two tone).
    float shift = ( vMisc.z - 0.5 ) * 0.12;
    d = length( p - vec2( 0.0, 0.05 ) ) - 0.5;
    d = min( d, length( p - vec2( -0.42 + shift, -0.12 ) ) - 0.34 );
    d = min( d, length( p - vec2( 0.42 - shift, -0.1 ) ) - 0.36 );
    d = min( d, length( p - vec2( 0.12 + shift, 0.42 ) ) - 0.34 );
    d = min( d, length( p - vec2( -0.2, -0.38 ) ) - 0.3 );
    rim = 0.1;
    if ( p.y < -0.12 ) fill *= 0.78;
  } else {
    // Flash: an eight point star.
    float a = atan( p.y, p.x );
    float lobes = pow( abs( cos( a * 4.0 ) ), 2.5 );
    d = length( p ) - ( 0.3 + 0.62 * lobes );
    rim = 0.1;
  }
  if ( d > 0.0 ) discard;
  bool onRim = d > -rim;
  vec3 color = onRim ? uInk : fill * vMisc.w;
  gl_FragColor = vec4( color, vColor.a );
}
`;

/** Seeds the random numbers of the pool, so tests can repeat a burst. */
const DEFAULT_SEED = 0x9e3779b9;

export class Vfx {
  /** Add this to the overlay scene. */
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  private readonly geometry: InstancedBufferGeometry;
  private readonly posSize: InstancedBufferAttribute;
  private readonly color: InstancedBufferAttribute;
  private readonly misc: InstancedBufferAttribute;

  private readonly alive = new Uint8Array(VFX_CAPACITY);
  private readonly kind = new Uint8Array(VFX_CAPACITY);
  private readonly x = new Float32Array(VFX_CAPACITY);
  private readonly y = new Float32Array(VFX_CAPACITY);
  private readonly z = new Float32Array(VFX_CAPACITY);
  private readonly vx = new Float32Array(VFX_CAPACITY);
  private readonly vy = new Float32Array(VFX_CAPACITY);
  private readonly vz = new Float32Array(VFX_CAPACITY);
  private readonly rotation = new Float32Array(VFX_CAPACITY);
  private readonly spin = new Float32Array(VFX_CAPACITY);
  private readonly age = new Float32Array(VFX_CAPACITY);
  private readonly life = new Float32Array(VFX_CAPACITY);
  private readonly size0 = new Float32Array(VFX_CAPACITY);
  private readonly size1 = new Float32Array(VFX_CAPACITY);
  private readonly red = new Float32Array(VFX_CAPACITY);
  private readonly green = new Float32Array(VFX_CAPACITY);
  private readonly blue = new Float32Array(VFX_CAPACITY);
  private readonly variant = new Float32Array(VFX_CAPACITY);
  private readonly glow = new Float32Array(VFX_CAPACITY);

  /** Slots 0 to `high - 1` may be alive; the draw count follows it. */
  private high = 0;
  private live = 0;
  private cursor = 0;
  private seed = DEFAULT_SEED;

  private readonly candyColors: readonly Color[];
  private readonly flashColor = paletteColor('candle');
  private readonly bloodColor = paletteColor('blood-candy');
  private readonly boneColor = paletteColor('bone');
  private readonly mistColor = paletteColor('mist');

  constructor() {
    const quad = new PlaneGeometry(1, 1);
    this.geometry = new InstancedBufferGeometry();
    // The unit quad's buffers are shared by every instance, so the quad itself is not kept or disposed.
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('uv', quad.getAttribute('uv'));
    this.geometry.instanceCount = 0;
    this.posSize = new InstancedBufferAttribute(new Float32Array(VFX_CAPACITY * 4), 4).setUsage(DynamicDrawUsage);
    this.color = new InstancedBufferAttribute(new Float32Array(VFX_CAPACITY * 4), 4).setUsage(DynamicDrawUsage);
    this.misc = new InstancedBufferAttribute(new Float32Array(VFX_CAPACITY * 4), 4).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('aPosSize', this.posSize);
    this.geometry.setAttribute('aColor', this.color);
    this.geometry.setAttribute('aMisc', this.misc);

    const material = new ShaderMaterial({
      name: 'vfx-sprites',
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: { uInk: new Uniform(paletteColor('ink')) },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    this.object = new Mesh(this.geometry, material);
    this.object.name = 'vfx';
    // Sprites move on the CPU every frame; static bounds would cull them wrongly.
    this.object.frustumCulled = false;
    this.candyColors = CANDY_TOKENS.map((token) => paletteColor(token));
  }

  /** Sprites alive now. */
  get activeCount(): number {
    return this.live;
  }

  /**
   * A correct answer: a flash of light, four puffs of smoke and a spray of candy at the wisp
   * (requirement 7.2). Takes `CORRECT_BURST_SPRITES` slots. Allocation free.
   */
  burstCorrect(x: number, y: number, z: number): void {
    this.emit(VfxKind.Flash, x, y, z, 0, 0, 0, 0.35, 0.5, 2.6, this.flashColor, 1.8);
    for (let i = 0; i < 4; i++) {
      const angle = this.random() * Math.PI * 2;
      this.emit(
        VfxKind.Smoke,
        x + Math.cos(angle) * 0.2,
        y + (this.random() - 0.3) * 0.3,
        z + Math.sin(angle) * 0.2,
        Math.cos(angle) * 0.5,
        0.5 + this.random() * 0.4,
        Math.sin(angle) * 0.5,
        0.8 + this.random() * 0.3,
        0.5,
        1.2 + this.random() * 0.5,
        i % 2 === 0 ? this.boneColor : this.mistColor,
        1,
      );
    }
    for (let i = 0; i < 18; i++) {
      const angle = this.random() * Math.PI * 2;
      const speed = 2.2 + this.random() * 2.6;
      const color = this.candyColors[Math.floor(this.random() * this.candyColors.length)] ?? this.flashColor;
      this.emit(
        VfxKind.Candy,
        x,
        y,
        z,
        Math.cos(angle) * speed,
        2.5 + this.random() * 3.5,
        Math.sin(angle) * speed,
        0.9 + this.random() * 0.5,
        0.42 + this.random() * 0.14,
        0.42 + this.random() * 0.14,
        color,
        1.25,
      );
    }
  }

  /** A wrong answer: a blood-candy flash and three red puffs where the wisp split. Takes `WRONG_PUFF_SPRITES` slots. */
  puffWrong(x: number, y: number, z: number): void {
    this.emit(VfxKind.Flash, x, y, z, 0, 0, 0, 0.3, 0.4, 1.7, this.bloodColor, 1.6);
    for (let i = 0; i < 3; i++) {
      const angle = this.random() * Math.PI * 2;
      this.emit(
        VfxKind.Smoke,
        x,
        y,
        z,
        Math.cos(angle) * 0.4,
        0.3 + this.random() * 0.3,
        Math.sin(angle) * 0.4,
        0.7 + this.random() * 0.3,
        0.4,
        0.9 + this.random() * 0.4,
        this.bloodColor,
        1,
      );
    }
  }

  /**
   * Puffy bone white smoke at a point: a skeleton collapses into a heap or reassembles (requirement 10.15).
   * Takes `SMOKE_PUFF_SPRITES` slots. Allocation free.
   */
  puffSmoke(x: number, y: number, z: number): void {
    for (let i = 0; i < SMOKE_PUFF_SPRITES; i++) {
      const angle = this.random() * Math.PI * 2;
      this.emit(
        VfxKind.Smoke,
        x + Math.cos(angle) * 0.25,
        y + (this.random() - 0.3) * 0.25,
        z + Math.sin(angle) * 0.25,
        Math.cos(angle) * 0.6,
        0.4 + this.random() * 0.4,
        Math.sin(angle) * 0.6,
        0.7 + this.random() * 0.3,
        0.45,
        1.3 + this.random() * 0.5,
        i % 2 === 0 ? this.boneColor : this.mistColor,
        1,
      );
    }
  }

  /** Removes every sprite (a new run, back to the title). */
  clear(): void {
    this.alive.fill(0);
    for (let i = 0; i < this.high; i++) this.posSize.setW(i, 0);
    this.posSize.needsUpdate = true;
    this.high = 0;
    this.live = 0;
    this.cursor = 0;
    this.geometry.instanceCount = 0;
  }

  /** Moves and ages the sprites on simulation time, so they slow down with the world. Allocation free. */
  update(simDt: number): void {
    if (this.high === 0 || !(simDt > 0)) return;
    let top = 0;
    for (let i = 0; i < this.high; i++) {
      if (this.alive[i] === 0) continue;
      const age = this.age[i]! + simDt;
      const life = this.life[i]!;
      if (age >= life) {
        this.alive[i] = 0;
        this.live -= 1;
        this.posSize.setW(i, 0);
        continue;
      }
      this.age[i] = age;
      top = i + 1;
      const t = age / life;
      const kind = this.kind[i];
      let alpha = 1;
      let size: number;
      if (kind === VfxKind.Candy) {
        const drag = Math.pow(CANDY_DRAG, simDt);
        this.vx[i] = this.vx[i]! * drag;
        this.vz[i] = this.vz[i]! * drag;
        this.vy[i] = this.vy[i]! * drag - CANDY_GRAVITY * simDt;
        this.rotation[i] = this.rotation[i]! + this.spin[i]! * simDt;
        // Full size, then a short shrink out.
        size = this.size0[i]! * (t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25);
      } else if (kind === VfxKind.Smoke) {
        const grow = 1 - (1 - t) * (1 - t);
        size = this.size0[i]! + (this.size1[i]! - this.size0[i]!) * grow;
        alpha = t < 0.3 ? 1 : 1 - (t - 0.3) / 0.7;
      } else {
        const pop = 1 - (1 - t) * (1 - t) * (1 - t);
        size = this.size0[i]! + (this.size1[i]! - this.size0[i]!) * pop;
        alpha = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
        this.rotation[i] = this.rotation[i]! + this.spin[i]! * simDt;
      }
      this.x[i] = this.x[i]! + this.vx[i]! * simDt;
      this.y[i] = this.y[i]! + this.vy[i]! * simDt;
      this.z[i] = this.z[i]! + this.vz[i]! * simDt;
      this.write(i, size, alpha);
    }
    this.high = top;
    this.geometry.instanceCount = top;
    this.posSize.needsUpdate = true;
    this.color.needsUpdate = true;
    this.misc.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.object.material.dispose();
  }

  /** Takes a free slot (or the slot after the last one given out when the pool is full) and fills it. */
  private emit(
    kind: VfxKind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    color: Color,
    glow: number,
  ): void {
    let slot = -1;
    for (let k = 0; k < VFX_CAPACITY; k++) {
      const candidate = (this.cursor + k) % VFX_CAPACITY;
      if (this.alive[candidate] === 0) {
        slot = candidate;
        break;
      }
    }
    if (slot < 0) {
      slot = this.cursor;
      this.live -= 1;
    }
    this.cursor = (slot + 1) % VFX_CAPACITY;
    this.alive[slot] = 1;
    this.live += 1;
    if (slot >= this.high) this.high = slot + 1;
    this.kind[slot] = kind;
    this.x[slot] = x;
    this.y[slot] = y;
    this.z[slot] = z;
    this.vx[slot] = vx;
    this.vy[slot] = vy;
    this.vz[slot] = vz;
    this.age[slot] = 0;
    this.life[slot] = life;
    this.size0[slot] = size0;
    this.size1[slot] = size1;
    this.red[slot] = color.r;
    this.green[slot] = color.g;
    this.blue[slot] = color.b;
    this.glow[slot] = glow;
    this.variant[slot] = this.random();
    // Smoke keeps its lower half dark at the bottom, so it does not turn; candy and flash spin.
    this.rotation[slot] = kind === VfxKind.Smoke ? 0 : this.random() * Math.PI * 2;
    this.spin[slot] = kind === VfxKind.Smoke ? 0 : (this.random() - 0.5) * (kind === VfxKind.Candy ? 14 : 2);
    this.write(slot, size0, 1);
    this.geometry.instanceCount = this.high;
    this.posSize.needsUpdate = true;
    this.color.needsUpdate = true;
    this.misc.needsUpdate = true;
  }

  /** Writes slot `i` into the instance attributes. */
  private write(i: number, size: number, alpha: number): void {
    this.posSize.setXYZW(i, this.x[i]!, this.y[i]!, this.z[i]!, size);
    this.color.setXYZW(i, this.red[i]!, this.green[i]!, this.blue[i]!, alpha);
    this.misc.setXYZW(i, this.kind[i]!, this.rotation[i]!, this.variant[i]!, this.glow[i]!);
  }

  /** A number in [0, 1) from a small xorshift generator. Allocation free. */
  private random(): number {
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s >>> 0;
    return this.seed / 4294967296;
  }
}
