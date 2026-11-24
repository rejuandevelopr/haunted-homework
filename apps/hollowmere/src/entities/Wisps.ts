// Answer Wisps (design 5.2, requirements 6.1, 6.2, 6.4, 6.6 and 6.7): small glowing slime ghosts,
// one per option of a multiple choice question, each holding a parchment sign with the option text
// and the kit shape marker. Draw calls do not grow with the number of wisps: every body is an
// instance of one InstancedMesh (capacity 16) and every sign an instance of a second one (capacity 8)
// that reads its slot of the shared sign atlas through a per instance UV attribute.
//
// `show` runs when a question is presented and may allocate. `update` and `writeTargets` run every
// frame and allocate nothing. Wisps never time out: they stay until `hide` (after a shot).
import { MAX_OPTIONS, answerMarker } from '@hlk/kit';
import {
  BufferAttribute,
  Color,
  ConeGeometry,
  DataTexture,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type MeshToonMaterial,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paletteColor, type PaletteToken } from '../render/palette';
import { getToonMaterial, TOON_PROGRAM_CACHE_KEY } from '../render/toonMaterials';
import { HIT_FLASH_TOKEN } from '../rules/hitFeedback';
import { MAX_TARGETS, TargetKind, type TargetSet } from '../rules/hitscan';
import { SIGN_SLOTS, signSlotUv, type SignUv } from '../rules/signAtlas';
import { createWispSlot, mixSeed, planWispSlots, type WispFigure, type WispSlot } from '../rules/wispLayout';
import { createWispPath, sampleWispPath, setupWispPath, type WispArea, type WispPath } from '../rules/wispPath';
import { SignAtlas } from './SignAtlas';

/** Body instances: 5 answer wisps, the red split wisps and the match spirits share this mesh. */
export const WISP_BODY_CAPACITY = 16;
/** Sign instances, one per atlas slot. */
export const WISP_SIGN_CAPACITY = SIGN_SLOTS;
/** Most answer wisps at once: one per option of the longest multiple choice question. */
export const MAX_ANSWER_WISPS = MAX_OPTIONS;

/** Radius of the round head of a wisp body, in meters. */
export const WISP_BODY_RADIUS = 0.36;
/** Hit sphere round the body: a little larger than the head, so a near miss on the edge still counts. */
export const WISP_HIT_RADIUS = 0.45;
/**
 * Glow of the body: emissive = instance color times this. At 1.35 the green channel of slime (linear
 * 0.66) stays just under 1 before lighting, so the body keeps its slime hue and toon band instead of
 * clipping to a flat pale disc, and the lit side still reaches the bloom threshold for a soft halo.
 */
export const WISP_GLOW = 1.35;
/** How far the sign sits in front of the body center, toward the camera. */
export const SIGN_FORWARD = WISP_BODY_RADIUS + 0.05;
/**
 * The sign's top edge sits this far below the body center: at the bottom of the head, so the whole
 * face, the paws and the lantern cap show above the sign.
 */
export const SIGN_TOP_BELOW = WISP_BODY_RADIUS;
/** The wisp shape `planWispSlots` lays out: the head is the body sphere stretched 5 percent upward. */
export const WISP_FIGURE: WispFigure = {
  headTop: WISP_BODY_RADIUS * 1.05,
  signTopBelow: SIGN_TOP_BELOW,
  bodyHalfWidth: WISP_BODY_RADIUS,
};

/** Palette tokens of the body (instance color) and the face. */
const BODY_TOKEN: PaletteToken = 'slime';
const FACE_TOKEN: PaletteToken = 'ink';
/** Emissive mask texels: the body glows, the face does not. */
const GLOW_UV = 0.75;
const PLAIN_UV = 0.25;

/**
 * The glow follows the instance color (vColor holds vertex color times instance color), so a red split
 * wisp glows red with the same material. The face vertices are ink and read the black mask texel.
 */
const WISP_GLOW_GLSL = /* glsl */ `totalEmissiveRadiance += hlkGlow;
#if defined( USE_EMISSIVEMAP ) && defined( USE_COLOR )
totalEmissiveRadiance = emissiveColor.rgb * vColor.rgb * hlkWispGlow;
#endif`;

/** The per instance atlas rectangle: vMapUv = uv * hlkSignUv.zw + hlkSignUv.xy. */
const SIGN_UV_GLSL = /* glsl */ `#include <uv_vertex>
#ifdef USE_MAP
vMapUv = uv * hlkSignUv.zw + hlkSignUv.xy;
#endif`;

/** The options of one multiple choice question, and where and how its wisps drift. */
export interface WispsShowOptions {
  /** Option texts, in option order (1 to `MAX_ANSWER_WISPS`). Drawn as plain text. */
  readonly options: readonly string[];
  /** Seeds the drift paths, for example the run seed plus the question number. */
  readonly seed: number;
  /** The zone's wisp area. */
  readonly area: WispArea;
  /** Speed cap in m/s: `ZONES[zone].wispMaxSpeed`. */
  readonly maxSpeed: number;
  /** The "High contrast answer signs" setting. */
  readonly highContrast: boolean;
}

/** A 2 texel emissive mask: left black (no glow), right white (glow). */
function createGlowMask(): DataTexture {
  const texture = new DataTexture(Uint8Array.from([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1, RGBAFormat);
  texture.name = 'wisp-glow-mask';
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Paints a part with one vertex color and one mask texel, then moves it into place. */
function part(
  geometry: BufferGeometry,
  token: PaletteToken | null,
  glow: boolean,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
): BufferGeometry {
  geometry.scale(sx, sy, sz).translate(x, y, z);
  const count = geometry.getAttribute('position').count;
  // The body is white, so the instance color alone sets it; the face is ink.
  const color = token ? paletteColor(token) : new Color().setScalar(1);
  const colors = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const u = glow ? GLOW_UV : PLAIN_UV;
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = 0.5;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * A low poly ghost facing +Z, holding its lantern sign: a round head, a body tapering down with a tail
 * that curls out to the right of the sign, two small oval ink eyes and a smile, and an ink lantern
 * cap with a knob sitting on the sign's top edge, so the sign reads as a lantern the ghost carries
 * (`gameplay.jpg`). The cap and knob are ink, so the instance color (slime, or blood-candy for a split
 * wisp) leaves them black. About 650 triangles.
 */
export function buildWispBodyGeometry(): BufferGeometry {
  const r = WISP_BODY_RADIUS;
  const capBase = -SIGN_TOP_BELOW;
  const capHeight = 0.08;
  const knobRadius = 0.035;
  const pieces = [
    part(new SphereGeometry(r, 12, 9), null, true, 0, 0, 0, 1, 1.05, 1),
    // Body: a cone pointing down from the middle of the head, mostly behind the sign.
    part(new ConeGeometry(r * 0.92, r * 1.5, 12, 1).rotateX(Math.PI), null, true, 0, -r * 0.7, 0),
    // Tail: a thin cone curling down and to the right; its tip (about 0.69 m out) pokes out beside the sign.
    part(new ConeGeometry(r * 0.42, r * 2.5, 10, 1).rotateX(Math.PI).rotateZ(1), null, true, r * 0.85, -r * 1.1, -r * 0.15),
    // Face: two small oval eyes and a smile (the lower half of a thin ring).
    part(new SphereGeometry(r * 0.12, 8, 6), FACE_TOKEN, false, -r * 0.3, r * 0.24, r * 0.95, 0.8, 1.35, 0.5),
    part(new SphereGeometry(r * 0.12, 8, 6), FACE_TOKEN, false, r * 0.3, r * 0.24, r * 0.95, 0.8, 1.35, 0.5),
    part(new TorusGeometry(r * 0.14, r * 0.04, 4, 10, Math.PI).rotateZ(Math.PI), FACE_TOKEN, false, 0, -r * 0.02, r * 0.98),
    // Lantern cap: a flat ink pyramid with a knob, sitting on the sign's top edge. No ring or paw: under
    // the smile an arch read as a frown and a paw as a chin.
    part(new SphereGeometry(knobRadius, 8, 6), FACE_TOKEN, false, 0, capBase + capHeight + knobRadius * 0.6, SIGN_FORWARD),
    part(new ConeGeometry(0.2, capHeight, 4, 1).rotateY(Math.PI / 4), FACE_TOKEN, false, 0, capBase + capHeight / 2, SIGN_FORWARD, 1, 1, 0.5),
  ];
  const merged = mergeGeometries(pieces, false);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error('Wisp body parts could not be merged.');
  merged.computeBoundingSphere();
  return merged;
}

/**
 * The body material: the shared toon setup (3 step ramp, shadow band, character lantern rim) with
 * vertex colors and a glow that follows the instance color.
 */
export function createWispBodyMaterial(): MeshToonMaterial {
  const source = new MeshLambertMaterial({
    vertexColors: true,
    emissive: paletteColor(BODY_TOKEN),
    // Its own mask texture also gives the body its own material instance in the toon cache.
    emissiveMap: createGlowMask(),
    emissiveIntensity: 1,
  });
  const material = getToonMaterial(source, null, { character: true });
  source.dispose();
  material.name = 'toon:wisp-body';
  // The vertex and instance colors carry the color, so the tint is the identity.
  material.color.setScalar(1);
  const glow = { value: WISP_GLOW };
  const toonPatch = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    toonPatch.call(material, shader, renderer);
    shader.uniforms['hlkWispGlow'] = glow;
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform vec3 hlkShadowTint;', () => 'uniform float hlkWispGlow;\nuniform vec3 hlkShadowTint;')
      .replace('totalEmissiveRadiance += hlkGlow;', () => WISP_GLOW_GLSL);
  };
  material.customProgramCacheKey = () => TOON_PROGRAM_CACHE_KEY + '-wisp-glow';
  return material;
}

/** The sign material: an unlit quad showing its atlas slot, so the signs read at night. */
export function createWispSignMaterial(atlas: SignAtlas): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ name: 'wisp-sign', map: atlas.texture });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', () => 'attribute vec4 hlkSignUv;\nvoid main() {')
      .replace('#include <uv_vertex>', () => SIGN_UV_GLSL);
  };
  material.customProgramCacheKey = () => 'hlk-wisp-sign-uv';
  return material;
}

const UP = new Vector3(0, 1, 0);

/** The two body colors a flashed wisp goes back to. */
const SLIME = paletteColor(BODY_TOKEN);
const RED = paletteColor('blood-candy');

/** What happened to the shown wisps: nothing yet, a correct shot (burst and fade), or a wrong one (red split). */
const Resolution = { None: 0, Correct: 1, Wrong: 2 } as const;
type Resolution = (typeof Resolution)[keyof typeof Resolution];

/** The wisps that were not shot shrink away over this many simulation seconds after a correct shot. */
export const FADE_SECONDS = 0.3;
/** The two red wisps of a wrong shot slide apart over this many simulation seconds, to `SPLIT_DISTANCE` each. */
export const SPLIT_SECONDS = 0.25;
export const SPLIT_DISTANCE = 0.55;

/** Quick start, soft stop: 0 to 1 over `t` from 0 to 1 (clamped). */
function easeOut(t: number): number {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return 1 - (1 - u) * (1 - u);
}

/** A point in world space. A three.js `Vector3` fits. */
export interface WispOrigin {
  x: number;
  y: number;
  z: number;
}

export class Wisps {
  /** Add this to the world scene. */
  readonly object = new Group();
  readonly bodies: InstancedMesh<BufferGeometry, MeshToonMaterial>;
  readonly signs: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  readonly atlas: SignAtlas;

  private readonly signUv: InstancedBufferAttribute;
  private readonly paths: WispPath[] = [];
  /** The drift slot of each wisp, from `planWispSlots`. */
  private readonly slots: WispSlot[] = [];
  /** Rows the current wisps use (0 when hidden). */
  private rowCount: 0 | 1 | 2 = 0;
  /** World size of each sign quad. */
  private readonly signWidth = new Float32Array(WISP_SIGN_CAPACITY);
  private readonly signHeight = new Float32Array(WISP_SIGN_CAPACITY);
  private readonly signRadius = new Float32Array(WISP_SIGN_CAPACITY);
  /** Body and sign centers of this frame, x y z per wisp. */
  private readonly bodyPos = new Float32Array(MAX_ANSWER_WISPS * 3);
  private readonly signPos = new Float32Array(MAX_ANSWER_WISPS * 3);
  private active = 0;
  /** Simulation seconds since the question was presented. */
  private clock = 0;
  /** The shot that answered this question (requirements 7.2, 8.1), and the option it hit. */
  private resolution: Resolution = Resolution.None;
  private resolvedOption = -1;
  /** Simulation seconds since the shot. */
  private resolveClock = 0;
  /** The wisp that is drawn white for the hit flash (requirement 24.1), or -1. */
  private flashOption = -1;
  private readonly flashColor = paletteColor(HIT_FLASH_TOKEN);

  private readonly point = new Vector3();
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private readonly turn = new Quaternion();
  private readonly matrix = new Matrix4();
  private readonly uv: SignUv = { offsetU: 0, offsetV: 0, scaleU: 0, scaleV: 0 };

  /**
   * @param camera The player camera (no parent, so its position is world space). Signs and faces turn to it.
   * @param atlas The shared sign atlas. Tests pass one on a stand in canvas.
   */
  constructor(
    private readonly camera: Object3D,
    atlas: SignAtlas = new SignAtlas(),
  ) {
    this.atlas = atlas;
    this.object.name = 'answer-wisps';

    this.bodies = new InstancedMesh(buildWispBodyGeometry(), createWispBodyMaterial(), WISP_BODY_CAPACITY);
    this.bodies.name = 'wisp-bodies';
    const slime = paletteColor(BODY_TOKEN);
    // Creates the instance color buffer now, so `show` never allocates it.
    for (let i = 0; i < WISP_BODY_CAPACITY; i++) this.bodies.setColorAt(i, slime);

    const signGeometry = new PlaneGeometry(1, 1);
    this.signUv = new InstancedBufferAttribute(new Float32Array(WISP_SIGN_CAPACITY * 4), 4);
    signGeometry.setAttribute('hlkSignUv', this.signUv);
    this.signs = new InstancedMesh(signGeometry, createWispSignMaterial(atlas), WISP_SIGN_CAPACITY);
    this.signs.name = 'wisp-signs';

    for (const mesh of [this.bodies, this.signs]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      // Instances move every frame; the bounds of the first frame would cull them wrongly.
      mesh.frustumCulled = false;
    }
    for (let i = 0; i < MAX_ANSWER_WISPS; i++) {
      this.paths.push(createWispPath());
      this.slots.push(createWispSlot());
    }
    this.object.add(this.bodies, this.signs);
  }

  /** Answer wisps on screen (0 when hidden). */
  get count(): number {
    return this.active;
  }

  /** Rows the current wisps drift in: 1, or 2 when the signs do not fit side by side (0 when hidden). */
  get rows(): 0 | 1 | 2 {
    return this.rowCount;
  }

  /** The drift slot of wisp `index` (read only; valid while it is shown). */
  slotOf(index: number): Readonly<WispSlot> | undefined {
    return index >= 0 && index < this.active ? this.slots[index] : undefined;
  }

  /**
   * Presents the wisps of one multiple choice question (requirement 6.1): one per option, signs drawn
   * into the atlas with the kit marker of each option (requirement 6.2) in the default or high contrast
   * style (requirement 6.4), drift paths seeded and capped at `maxSpeed`. Each wisp drifts in its own
   * slot of the area (`planWispSlots`), so signs never cover each other. Replaces any wisps shown before.
   */
  show(options: WispsShowOptions): void {
    const n = options.options.length;
    if (n > MAX_ANSWER_WISPS) {
      throw new RangeError('At most ' + String(MAX_ANSWER_WISPS) + ' answer wisps can be shown.');
    }
    if (n === 0) {
      this.hide();
      return;
    }
    const slime = paletteColor(BODY_TOKEN);
    this.resolution = Resolution.None;
    this.resolvedOption = -1;
    this.resolveClock = 0;
    this.flashOption = -1;
    for (let i = 0; i < WISP_SIGN_CAPACITY; i++) {
      // Every slot goes back to slime, including the slot the red twin of a wrong shot used.
      this.bodies.setColorAt(i, slime);
      if (i >= n) {
        this.atlas.clearSlot(i);
        continue;
      }
      const layout = this.atlas.drawSign(i, options.options[i]!, answerMarker(i), options.highContrast);
      this.signWidth[i] = layout.widthMeters;
      this.signHeight[i] = layout.heightMeters;
      this.signRadius[i] = (layout.widthMeters + layout.heightMeters) / 4;
      signSlotUv(i, layout.widthPx, layout.heightPx, this.uv);
      this.signUv.setXYZW(i, this.uv.offsetU, this.uv.offsetV, this.uv.scaleU, this.uv.scaleV);
    }
    this.rowCount = planWispSlots(options.area, WISP_FIGURE, this.signWidth, this.signHeight, n, this.slots);
    for (let i = 0; i < n; i++) {
      // One lane per slot; the mixed seed gives every wisp its own phases.
      setupWispPath(this.paths[i]!, this.slots[i]!, mixSeed(options.seed, i), 0, 1, options.maxSpeed);
    }
    this.atlas.commit();
    this.signUv.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;

    this.active = n;
    this.clock = 0;
    this.bodies.count = n;
    this.signs.count = n;
    this.bodies.visible = true;
    this.signs.visible = true;
    this.update(0);
  }

  /** Removes every answer wisp. Wisps have no timer: this is the only way they leave (requirement 6.7). */
  hide(): void {
    this.active = 0;
    this.rowCount = 0;
    this.clock = 0;
    this.resolution = Resolution.None;
    this.resolvedOption = -1;
    this.resolveClock = 0;
    this.flashOption = -1;
    this.bodies.count = 0;
    this.signs.count = 0;
    this.bodies.visible = false;
    this.signs.visible = false;
  }

  /**
   * Drifts the wisps on simulation time and turns faces and signs to the camera around the Y axis.
   * Allocation free.
   */
  update(simDt: number): void {
    const n = this.active;
    if (n === 0) return;
    if (simDt > 0) {
      this.clock += simDt;
      if (this.resolution !== Resolution.None) this.resolveClock += simDt;
    }
    const cam = this.camera.position;
    const point = this.point;
    const resolution = this.resolution;
    const resolved = this.resolvedOption;
    // After a correct shot the others shrink away; after a wrong one the shot wisp slides apart.
    const fade = resolution === Resolution.Correct ? Math.max(0, 1 - this.resolveClock / FADE_SECONDS) : 1;
    const split = resolution === Resolution.Wrong ? easeOut(this.resolveClock / SPLIT_SECONDS) * SPLIT_DISTANCE : 0;
    for (let i = 0; i < n; i++) {
      sampleWispPath(this.paths[i]!, this.clock, point);
      const yaw = Math.atan2(cam.x - point.x, cam.z - point.z);
      this.turn.setFromAxisAngle(UP, yaw);
      // The shot wisp of a correct answer is gone (the burst replaces it) once its white flash is over; the
      // others fade out.
      const gone = i === resolved && this.flashOption !== i;
      const scale = resolution === Resolution.Correct ? (gone ? 0 : i === resolved ? 1 : fade) : 1;
      // The shot wisp of a wrong answer is the left red twin; the right twin is the extra body after the last wisp.
      const wrongTwin = resolution === Resolution.Wrong && i === resolved;
      const side = wrongTwin ? -split : 0;
      point.x += Math.cos(yaw) * side;
      point.z -= Math.sin(yaw) * side;
      this.size.set(scale, scale, scale);
      this.matrix.compose(point, this.turn, this.size);
      this.bodies.setMatrixAt(i, this.matrix);

      const w = this.signWidth[i]!;
      const h = this.signHeight[i]!;
      this.at.set(
        point.x + Math.sin(yaw) * SIGN_FORWARD * scale,
        point.y - (SIGN_TOP_BELOW + h / 2) * scale,
        point.z + Math.cos(yaw) * SIGN_FORWARD * scale,
      );
      this.size.set(w * scale, h * scale, scale);
      this.matrix.compose(this.at, this.turn, this.size);
      this.signs.setMatrixAt(i, this.matrix);

      const k = i * 3;
      this.bodyPos[k] = point.x;
      this.bodyPos[k + 1] = point.y;
      this.bodyPos[k + 2] = point.z;
      this.signPos[k] = this.at.x;
      this.signPos[k + 1] = this.at.y;
      this.signPos[k + 2] = this.at.z;

      if (wrongTwin) {
        // The right twin: the same drift point, the other way.
        point.x += Math.cos(yaw) * split * 2;
        point.z -= Math.sin(yaw) * split * 2;
        this.size.set(1, 1, 1);
        this.matrix.compose(point, this.turn, this.size);
        this.bodies.setMatrixAt(n, this.matrix);
      }
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.signs.instanceMatrix.needsUpdate = true;
  }

  /**
   * The player shot the right wisp (requirement 7.2): that wisp is gone (the caller bursts light and
   * candy at `out`) and the other wisps shrink away. The wisps stop being targets at once.
   *
   * @param option The option index of the wisp that was hit.
   * @param out Receives the world position of the shot wisp.
   * @returns False when there is no such wisp or the question was already answered.
   */
  resolveCorrect(option: number, out: WispOrigin): boolean {
    if (!this.canResolve(option, out)) return false;
    this.resolution = Resolution.Correct;
    this.resolvedOption = option;
    this.resolveClock = 0;
    return true;
  }

  /**
   * The player shot a wrong wisp (requirement 8.1): it turns blood-candy red and splits into two red wisps
   * that slide apart. The other wisps keep drifting until the next question is shown. The wisps stop being
   * targets at once.
   *
   * @param option The option index of the wisp that was hit.
   * @param out Receives the world position of the shot wisp.
   * @returns False when there is no such wisp or the question was already answered.
   */
  resolveWrong(option: number, out: WispOrigin): boolean {
    if (!this.canResolve(option, out)) return false;
    const red = paletteColor('blood-candy');
    this.bodies.setColorAt(option, red);
    // The twin takes the slot after the last wisp, so the instance range stays contiguous.
    this.bodies.setColorAt(this.active, red);
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    this.bodies.count = this.active + 1;
    this.resolution = Resolution.Wrong;
    this.resolvedOption = option;
    this.resolveClock = 0;
    // Place the twins now, so the first frame after the shot already shows both.
    this.update(0);
    return true;
  }

  /**
   * The hit flash (requirement 24.1): wisp `option` is drawn white through its instance color while `on`, and goes
   * back to its own color when off (slime, or blood-candy for the shot wisp of a wrong answer). `Game` times it
   * (0.1 s). Only one wisp flashes at a time. After a correct shot the flashing wisp stays on screen until the
   * flash is over, then the burst has it. An option that is not shown does nothing. Allocation free.
   */
  setHitFlash(option: number, on: boolean): void {
    if (!Number.isInteger(option) || option < 0 || option >= this.active) return;
    if (on) {
      this.flashOption = option;
      this.bodies.setColorAt(option, this.flashColor);
    } else {
      if (this.flashOption === option) this.flashOption = -1;
      const red = this.resolution === Resolution.Wrong && option === this.resolvedOption;
      this.bodies.setColorAt(option, red ? RED : SLIME);
    }
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
  }

  /** True when the wisps show, none was shot yet and `option` is one of them. Writes its position to `out`. */
  private canResolve(option: number, out: WispOrigin): boolean {
    if (this.resolution !== Resolution.None || !Number.isInteger(option) || option < 0 || option >= this.active) return false;
    const k = option * 3;
    out.x = this.bodyPos[k]!;
    out.y = this.bodyPos[k + 1]!;
    out.z = this.bodyPos[k + 2]!;
    return true;
  }

  /**
   * Appends two spheres per wisp to the target set: the body (a digit key target) and its sign (shootable,
   * but not counted again by the digit keys). Both carry `TargetKind.Wisp` and the option index as `ref`.
   * Allocation free.
   */
  writeTargets(set: TargetSet): void {
    // A shot question has no targets left: the answer is given.
    if (this.resolution !== Resolution.None) return;
    const n = this.active;
    for (let i = 0; i < n; i++) {
      if (set.count + 2 > MAX_TARGETS) return;
      const k = i * 3;
      let t = set.count;
      set.x[t] = this.bodyPos[k]!;
      set.y[t] = this.bodyPos[k + 1]!;
      set.z[t] = this.bodyPos[k + 2]!;
      set.radius[t] = WISP_HIT_RADIUS;
      set.kind[t] = TargetKind.Wisp;
      set.ref[t] = i;
      set.answerTarget[t] = 1;
      set.onScreen[t] = 0;
      t += 1;
      set.x[t] = this.signPos[k]!;
      set.y[t] = this.signPos[k + 1]!;
      set.z[t] = this.signPos[k + 2]!;
      set.radius[t] = this.signRadius[i]!;
      set.kind[t] = TargetKind.Wisp;
      set.ref[t] = i;
      set.answerTarget[t] = 0;
      set.onScreen[t] = 0;
      set.count = t + 1;
    }
  }

  /** The option index of target `index` when it is an answer wisp, or -1 (a miss, or another kind of target). */
  optionAt(set: TargetSet, index: number): number {
    if (index < 0 || index >= set.count || set.kind[index] !== TargetKind.Wisp) return -1;
    const option = set.ref[index]!;
    return option < this.active ? option : -1;
  }

  dispose(): void {
    this.bodies.geometry.dispose();
    this.signs.geometry.dispose();
    this.signs.material.dispose();
    this.atlas.dispose();
  }
}
