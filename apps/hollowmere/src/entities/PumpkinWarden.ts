// The Pumpkin Warden view (design 5.9, requirements 16.1 and 16.5): the boss at the top of the Bell Tower. It holds a
// scroll in his right hand that shows the prompt of the current question, leans back during the 0.5 s wind up of a
// seed volley and then throws the seeds, and shows how many shell cracks the pumpkin has. It uses only the named
// parts of `PumpkinWardenModel` (root, head, scrollHand, shellMaterial, clips), so a Blender model can replace the
// code built one without touching this file. The rules of the volley live in `rules/boss.ts`; boss phases and the
// reaction to answers are `Game`'s job (task 26).
//
// `setPrompt`, `setCrackStage`, `startVolley` and `placeAt` run on events and may allocate. `update` runs every
// frame and allocates nothing.
import {
  AnimationMixer,
  DoubleSide,
  Group,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  CanvasTexture,
  SRGBColorSpace,
  Vector3,
  type AnimationAction,
  type Object3D,
} from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { PALETTE } from '../render/palette';
import {
  SEED_COUNT,
  WIND_UP_SECONDS,
  cancelVolley,
  createVolley,
  startVolley,
  step as stepVolley,
  windUpLean,
} from '../rules/boss';
import {
  WARDEN_SCROLL_BORDER_PX,
  WARDEN_SCROLL_HEIGHT_PX,
  WARDEN_SCROLL_ROLL_PX,
  WARDEN_SCROLL_WIDTH_PX,
  fitWardenText,
} from '../rules/wardenScroll';
import { scrollFont } from '../rules/worldScroll';
import { type ScrollCanvas, type ScrollContext2D } from './WorldScroll';
import {
  CRACK_HEIGHT_PX,
  CRACK_WIDTH_PX,
  PUMPKIN_HEIGHT,
  WARDEN_SCALE,
  buildPumpkinWardenModel,
  createPumpkinWardenMaterials,
  type CrackCanvas,
  type PumpkinWardenModel,
} from './models/pumpkinWardenModel';

/** Shell cracks the pumpkin can show: one per boss phase broken (requirement 16.5). */
export const MAX_CRACK_STAGE = 3;

/**
 * The cracks of each stage as lines on the equirect crack map (`u` round the pumpkin with the front at 0.5, `v` from
 * the bottom 0 to the crown 1). Stage `n` draws the lines of stages 1 to `n`.
 */
export const CRACK_STAGES: readonly (readonly (readonly (readonly [number, number])[])[])[] = [
  [
    [[0.46, 0.99], [0.44, 0.88], [0.47, 0.78], [0.43, 0.68], [0.45, 0.56], [0.42, 0.46], [0.44, 0.36]],
    [[0.44, 0.88], [0.4, 0.82], [0.38, 0.73], [0.36, 0.62]],
  ],
  [
    [[0.58, 0.98], [0.6, 0.86], [0.57, 0.75], [0.62, 0.65], [0.6, 0.53], [0.63, 0.42], [0.6, 0.32]],
    [[0.6, 0.86], [0.65, 0.8], [0.66, 0.7]],
    [[0.35, 0.96], [0.33, 0.85], [0.36, 0.74], [0.33, 0.62]],
  ],
  [
    [[0.5, 1], [0.52, 0.9], [0.49, 0.8], [0.51, 0.7], [0.49, 0.58], [0.52, 0.46]],
    [[0.71, 0.93], [0.73, 0.8], [0.7, 0.67]],
    [[0.28, 0.92], [0.26, 0.78], [0.29, 0.66]],
    [[0.54, 0.9], [0.57, 0.84]],
    [[0.12, 0.9], [0.1, 0.76]],
    [[0.9, 0.92], [0.92, 0.78]],
  ],
];

/** Width of a crack line on the crack map, in pixels. */
export const CRACK_LINE_PX = 12;

/** How far the warden leans back at the end of the wind up, in radians. */
export const WIND_UP_PITCH = 0.3;

/** Where the scroll sits in the model axes around the hand: up from the hand, turned a little toward the middle. */
export const SCROLL_OFFSET = [-0.3, 0.45, 0.15] as const;
export const SCROLL_YAW = 0.3;
/** Size of the scroll in rig meters. */
export const SCROLL_WIDTH = 0.95;
export const SCROLL_HEIGHT = SCROLL_WIDTH * (WARDEN_SCROLL_HEIGHT_PX / WARDEN_SCROLL_WIDTH_PX);

/** Where the seeds leave: in front of the pumpkin, at mouth height, in rig meters. */
export const SEED_ORIGIN_FORWARD = 0.75;
export const SEED_ORIGIN_HEIGHT = PUMPKIN_HEIGHT * 0.35;

/** Crossfade between the idle and the wind up clips, in seconds. */
const CLIP_FADE = 0.15;
/** How long the wind up clip plays before the idle returns, in sim seconds. */
const THROW_SECONDS = WIND_UP_SECONDS + 0.6;

/** Where seeds go: `Seeds` fits. */
export interface WardenSeeds {
  release(ox: number, oy: number, oz: number, count?: number): number;
}

export interface PumpkinWardenOptions {
  /** Takes the seeds of a volley. */
  readonly seeds: WardenSeeds;
  /** The scroll canvas. Tests pass a stand in. */
  readonly scrollCanvas?: ScrollCanvas;
}

function createScrollCanvas(): ScrollCanvas {
  return document.createElement('canvas');
}

export class PumpkinWarden {
  /** Add this to the world scene. Place it with `placeAt`. */
  readonly object = new Group();
  readonly model: PumpkinWardenModel;
  readonly scrollTexture: CanvasTexture;
  readonly scroll: Mesh<PlaneGeometry, MeshBasicMaterial>;

  private readonly seeds: WardenSeeds;
  private readonly mixer: AnimationMixer;
  private readonly idle: AnimationAction;
  private readonly windUp: AnimationAction;
  private readonly volley = createVolley();
  private readonly scrollContext: ScrollContext2D;
  private readonly crackCanvas: CrackCanvas;
  private shownPrompt: string | null = null;
  private stage = 0;
  private throwLeft = 0;
  private yaw = 0;
  private readonly origin = new Vector3();

  constructor(model: PumpkinWardenModel, options: PumpkinWardenOptions) {
    this.model = model;
    this.seeds = options.seeds;
    this.object.name = 'pumpkin-warden-view';
    model.root.scale.setScalar(WARDEN_SCALE);
    this.object.add(model.root);
    this.object.visible = false;

    // The animation: the idle loops, the wind up plays over it for the length of a throw.
    this.mixer = new AnimationMixer(model.root);
    const clips = model.root.animations;
    const find = (name: string): AnimationAction => {
      const clip = clips.find((c) => c.name === name);
      if (clip === undefined) throw new Error(`The Pumpkin Warden model has no clip "${name}".`);
      return this.mixer.clipAction(clip);
    };
    this.idle = find(model.clips.idle);
    this.windUp = find(model.clips.windUp);
    this.idle.setLoop(LoopRepeat, Infinity).play();
    this.windUp.setLoop(LoopOnce, 1);
    this.windUp.clampWhenFinished = false;
    this.windUp.setEffectiveWeight(0);
    this.mixer.update(0);

    // The scroll: a plane in the hand, with the prompt on a canvas texture.
    const canvas = options.scrollCanvas ?? createScrollCanvas();
    canvas.width = WARDEN_SCROLL_WIDTH_PX;
    canvas.height = WARDEN_SCROLL_HEIGHT_PX;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The Pumpkin Warden scroll needs a 2D canvas.');
    this.scrollContext = context;
    this.scrollTexture = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
    this.scrollTexture.name = 'warden-scroll';
    this.scrollTexture.colorSpace = SRGBColorSpace;
    this.scrollTexture.anisotropy = 4;
    const material = new MeshBasicMaterial({ name: 'warden-scroll', map: this.scrollTexture, fog: false, side: DoubleSide });
    this.scroll = new Mesh(new PlaneGeometry(SCROLL_WIDTH, SCROLL_HEIGHT), material);
    this.scroll.name = 'warden-scroll';
    this.scroll.position.set(...SCROLL_OFFSET);
    this.scroll.rotation.y = SCROLL_YAW;
    this.scroll.frustumCulled = false;
    model.scrollHand.add(this.scroll);
    this.drawScroll('');

    // The cracks: the crack map of the shell, empty at first.
    const crackMap = model.shellMaterial.userData['crackMap'] as { image?: unknown } | undefined;
    const image = crackMap?.image as CrackCanvas | undefined;
    if (image === undefined) throw new Error('The Pumpkin Warden shell has no crack map.');
    this.crackCanvas = image;
    this.drawCracks();
  }

  /** Loads the warrior, the jack o' lantern and the rig clips, composes the model and builds the warden. */
  static async load(assets: AssetLoader, seeds: WardenSeeds): Promise<PumpkinWarden> {
    const [body, head, general] = await Promise.all([
      assets.instantiate('skeleton_warrior'),
      assets.instantiate('pumpkin_jack'),
      assets.load('anim_general'),
    ]);
    const model = buildPumpkinWardenModel({ body, head, clips: general.animations }, createPumpkinWardenMaterials());
    return new PumpkinWarden(model, { seeds });
  }

  /** The prompt on the scroll, or null before the first. */
  get prompt(): string | null {
    return this.shownPrompt;
  }

  /** Shell cracks shown, 0 to `MAX_CRACK_STAGE`. */
  get crackStage(): number {
    return this.stage;
  }

  /** True while the volley winds up. */
  get windingUp(): boolean {
    return this.volley.pending > 0;
  }

  get visible(): boolean {
    return this.object.visible;
  }

  /** Stands the warden with his feet at (x, y, z), facing (faceX, faceZ). */
  placeAt(x: number, y: number, z: number, faceX: number, faceZ: number): void {
    this.object.position.set(x, y, z);
    const dx = faceX - x;
    const dz = faceZ - z;
    this.yaw = dx * dx + dz * dz > 1e-6 ? Math.atan2(dx, dz) : 0;
    this.object.rotation.set(0, this.yaw, 0);
  }

  /** Shows or hides the warden. A hidden warden costs nothing. */
  setActive(active: boolean): void {
    this.object.visible = active;
    if (!active) this.reset();
  }

  /** Shows `prompt` on the scroll as plain text (redraws only when it changed). */
  setPrompt(prompt: string): void {
    if (prompt === this.shownPrompt) return;
    this.shownPrompt = prompt;
    this.drawScroll(prompt);
  }

  /** Shows `stage` shell cracks (0 to `MAX_CRACK_STAGE`; other values are clamped). */
  setCrackStage(stage: number): void {
    const next = stage >= MAX_CRACK_STAGE ? MAX_CRACK_STAGE : stage > 0 ? Math.floor(stage) : 0;
    if (next === this.stage) return;
    this.stage = next;
    this.drawCracks();
  }

  /** A wrong answer: the warden winds up for 0.5 s and throws a volley (requirement 16.6). */
  startVolley(): void {
    if (!this.object.visible || this.volley.pending > 0) return;
    startVolley(this.volley);
    this.throwLeft = THROW_SECONDS;
    this.windUp.reset().setEffectiveWeight(1).fadeIn(CLIP_FADE).play();
    this.idle.fadeOut(CLIP_FADE);
  }

  /**
   * The third phase is broken (requirement 16.9): writes where his head is to `out` (the candy bursts there) and
   * hides him. Event time.
   */
  defeat(out: { x: number; y: number; z: number }): void {
    this.model.head.getWorldPosition(this.origin);
    out.x = this.origin.x;
    out.y = this.origin.y;
    out.z = this.origin.z;
    this.setActive(false);
  }

  /**
   * Cancels a volley in progress (the wind up and the throw), upright and idle again. Keeps the shell cracks.
   * Relaxed_Mode switched on during the fight uses it (requirement 27.2). Event time.
   */
  calm(): void {
    cancelVolley(this.volley);
    this.throwLeft = 0;
    this.model.root.rotation.x = 0;
    this.windUp.stop();
    this.idle.reset().setEffectiveWeight(1).play();
  }

  /** Back to the start: no cracks, no volley, upright, idle. */
  reset(): void {
    this.calm();
    this.setCrackStage(0);
  }

  /**
   * Plays the animation, leans back during the wind up and throws the seeds when it ends, for `simDt` simulation
   * seconds (the card slows it down like the rest of the world). Allocation free.
   */
  update(simDt: number): void {
    if (!this.object.visible || !(simDt > 0)) return;
    this.mixer.update(simDt);
    const released = stepVolley(this.volley, simDt);
    const lean = windUpLean(this.volley);
    this.model.root.rotation.x = lean > 0 ? -lean * WIND_UP_PITCH : 0;
    if (released > 0) this.throwSeeds(released);
    if (this.throwLeft > 0) {
      this.throwLeft -= simDt;
      if (this.throwLeft <= 0) {
        this.throwLeft = 0;
        this.windUp.fadeOut(CLIP_FADE);
        this.idle.reset().setEffectiveWeight(1).fadeIn(CLIP_FADE).play();
        this.model.root.rotation.x = 0;
      }
    }
  }

  /** Throws `count` seeds from in front of the pumpkin at mouth height. */
  private throwSeeds(count: number): void {
    const head: Object3D = this.model.head;
    head.getWorldPosition(this.origin);
    const forward = SEED_ORIGIN_FORWARD * WARDEN_SCALE;
    this.origin.x += Math.sin(this.yaw) * forward;
    this.origin.z += Math.cos(this.yaw) * forward;
    this.origin.y += SEED_ORIGIN_HEIGHT * WARDEN_SCALE;
    this.seeds.release(this.origin.x, this.origin.y, this.origin.z, count > 0 ? count : SEED_COUNT);
  }

  /** The scroll: bone parchment with mist rolls at both ends, ink lines and the prompt in dark ink. */
  private drawScroll(prompt: string): void {
    const ctx = this.scrollContext;
    const w = WARDEN_SCROLL_WIDTH_PX;
    const h = WARDEN_SCROLL_HEIGHT_PX;
    const border = WARDEN_SCROLL_BORDER_PX;
    const roll = WARDEN_SCROLL_ROLL_PX;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = PALETTE.bone;
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = border;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PALETTE.ink;
    for (const y of [0, h - roll]) {
      ctx.fillStyle = PALETTE.mist;
      ctx.fillRect(0, y, w, roll);
      ctx.strokeRect(border / 2, y + border / 2, w - border, roll - border);
      // A second ink line along the roll, so it reads as a curl.
      ctx.beginPath();
      ctx.moveTo(border, y + roll / 2);
      ctx.lineTo(w - border, y + roll / 2);
      ctx.stroke();
    }
    ctx.strokeRect(border / 2, border / 2, w - border, h - border);

    const layout = fitWardenText(prompt, (text, sizePx) => {
      ctx.font = scrollFont(sizePx);
      return ctx.measureText(text).width;
    });
    ctx.font = scrollFont(layout.fontPx);
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < layout.lines.length; i++) {
      ctx.fillText(layout.lines[i]!, layout.centerX, layout.baselines[i]!, layout.maxWidthPx);
    }
    this.scrollTexture.needsUpdate = true;
  }

  /** The crack map: ink lines of every stage up to the current one, on a clear canvas. */
  private drawCracks(): void {
    const ctx = this.crackCanvas.getContext('2d');
    if (ctx === null) return;
    ctx.clearRect(0, 0, CRACK_WIDTH_PX, CRACK_HEIGHT_PX);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = CRACK_LINE_PX;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let s = 0; s < this.stage; s++) {
      for (const line of CRACK_STAGES[s]!) {
        ctx.beginPath();
        for (let i = 0; i < line.length; i++) {
          const x = line[i]![0] * CRACK_WIDTH_PX;
          const y = (1 - line[i]![1]) * CRACK_HEIGHT_PX;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    const texture = this.model.shellMaterial.userData['crackMap'] as { needsUpdate: boolean };
    texture.needsUpdate = true;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.scroll.geometry.dispose();
    this.scroll.material.dispose();
    this.scrollTexture.dispose();
  }
}
