// The candle row (design 5.6, requirements 9.3, 9.4 and 9.9): the mechanic of an `order` question.
// One candle per item stands in a row on a stone shelf, numbered 1 to n from left to right (a candle's
// number is its item index plus one). A parchment tag on the shelf front shows the number and the item
// text. Each candle is a shootable answer target (`TargetKind.Candle`, `ref` = item index), so the digit
// keys 1 to 8 pick the Nth candle from the left through `nthFromLeft` (requirement 9.9).
//
// Four draw calls whatever the item count: the shelf, one instanced mesh of wax bodies, one of flames
// (an unlit candle has a flame of instance scale 0) and one of tags that read their slot of a second sign
// atlas through a per instance UV attribute, like the Answer_Wisp signs. The tag text is drawn with
// `fillText` only, so pack text never runs as markup.
//
// The entity is a view. `rules/orderPuzzle` owns the puzzle (`shootCandle`, `orderResponse`); the presenter
// passes the lighting order to `setLit` after every shot and calls `reset` after a wrong answer. A shot that
// only lights or puts out a candle sends nothing to the kit: only a full `orderResponse` does.
// `show` runs when a question is presented and may allocate. `update` and `writeTargets` run every frame
// and allocate nothing.
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type MeshToonMaterial,
} from 'three';
import { paletteColor } from '../render/palette';
import { getToonMaterial } from '../render/toonMaterials';
import { HIT_FLASH_TOKEN } from '../rules/hitFeedback';
import { MAX_TARGETS, TargetKind, type TargetSet } from '../rules/hitscan';
import { SIGN_SLOTS, signSlotUv, type SignUv } from '../rules/signAtlas';
import { SIGN_SLOT_WIDTH_PX } from '../rules/signLayout';
import { SignAtlas } from './SignAtlas';
import { createWispSignMaterial } from './Wisps';

/** Most candles in a row: the kit's `order` question has 2 to 8 items, and the tag atlas has 8 slots. */
export const MAX_CANDLES = SIGN_SLOTS;

/** Distance between candle centers along the row, in meters. */
export const CANDLE_SPACING = 1.2;
/** Shelf size in meters: it reaches half a spacing past the end candles, and its top is `SHELF_HEIGHT` above the ground. */
export const SHELF_HEIGHT = 0.9;
export const SHELF_DEPTH = 0.5;
const SHELF_MARGIN = CANDLE_SPACING / 2;

export const WAX_RADIUS = 0.12;
export const WAX_HEIGHT = 0.5;
const FLAME_WIDTH = 0.14;
const FLAME_HEIGHT = 0.22;
/** Gap between the wax top and the flame base (the wick). */
const WICK = 0.02;

/** The hit sphere of a candle: centered on the upper wax, with room for the flame. Spheres stay apart at `CANDLE_SPACING`. */
export const CANDLE_HIT_RADIUS = 0.45;
const HIT_CENTER_Y = SHELF_HEIGHT + WAX_HEIGHT * 0.8;

/** World size of one tag pixel: a full 512 px slot is 1.1 m wide, so the tags of neighbours never touch. */
export const TAG_METERS_PER_PX = 1.1 / SIGN_SLOT_WIDTH_PX;
/** Height of the tag center above the ground, on the shelf front. */
const TAG_Y = SHELF_HEIGHT / 2;
/** The tag floats this far in front of the shelf face. */
const TAG_OFFSET = 0.012;

/** Emissive strength of the flame (blooms like a lantern flame) and of the wax (lit by its own flame, under the bloom threshold). */
const FLAME_GLOW = 1.6;
const WAX_GLOW = 0.2;

/** A flame grows to full size at this rate (per second) and shrinks away at the same rate. */
const FLAME_RATE = 8;
/** A candle that has just been lit flares to `1 + FLARE_SIZE` times its size and settles back at `FLARE_DECAY` per second. */
const FLARE_SIZE = 0.4;
const FLARE_DECAY = 4;
/** Lit flames flicker by this share of their size, at about 1.8 turns per second. */
const FLICKER = 0.08;
const FLICKER_SPEED = 11;

/**
 * The wax is mist colored and the instance color multiplies it, so a plain white instance color leaves it as it
 * is. The hit flash (requirement 24.1) uses the flash token times this, which takes the wax past white.
 */
export const WAX_FLASH_BOOST = 3;

/** The items of one `order` question and the signs style. */
export interface OrderCandlesShowOptions {
  /** Item texts in pack order (2 to `MAX_CANDLES`; one is allowed, none hides the row). Drawn as plain text. */
  readonly items: readonly string[];
  /** The "High contrast answer signs" setting. */
  readonly highContrast: boolean;
}

/** A point in world space. A three.js `Vector3` fits. */
export interface CandleOrigin {
  x: number;
  y: number;
  z: number;
}

function toon(source: MeshLambertMaterial): MeshToonMaterial {
  const material = getToonMaterial(source);
  source.dispose();
  return material;
}

/** The shared toon wax: mist, warmed a little by its own flame (the same look as the window sill candles). */
export function createWaxMaterial(): MeshToonMaterial {
  return toon(new MeshLambertMaterial({ color: paletteColor('mist'), emissive: paletteColor('candle'), emissiveIntensity: WAX_GLOW }));
}

/** The shared toon flame: a pumpkin body with a candle glow, so it blooms but keeps an orange, not white, look. */
export function createFlameMaterial(): MeshToonMaterial {
  return toon(new MeshLambertMaterial({ color: paletteColor('pumpkin'), emissive: paletteColor('candle'), emissiveIntensity: FLAME_GLOW }));
}

/** The shared toon shelf: stone-blue. */
export function createShelfMaterial(): MeshToonMaterial {
  return toon(new MeshLambertMaterial({ color: paletteColor('stone-blue') }));
}

export class OrderCandles {
  /** Add this to the world scene. Hidden until `show`. */
  readonly object = new Group();
  readonly shelf: Mesh<BoxGeometry, MeshToonMaterial>;
  readonly wax: InstancedMesh<BufferGeometry, MeshToonMaterial>;
  readonly flames: InstancedMesh<BufferGeometry, MeshToonMaterial>;
  readonly tags: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  /** The second sign atlas: the number and item text of every tag. */
  readonly atlas: SignAtlas;

  private readonly tagUv: InstancedBufferAttribute;
  private active = 0;
  /** 1 for a candle that should burn, 0 for one that should be out. */
  private readonly burning = new Uint8Array(MAX_CANDLES);
  /** Flame size 0 to 1 per candle, eased toward `burning`. */
  private readonly level = new Float32Array(MAX_CANDLES);
  /** Extra flame size right after lighting, 1 down to 0. */
  private readonly flare = new Float32Array(MAX_CANDLES);
  private clock = 0;
  /** The candle whose wax is drawn white for the hit flash, or -1. */
  private flashItem = -1;
  /** The wax at rest (the instance color is the identity) and at the top of the hit flash. */
  private readonly waxColor = new Color(1, 1, 1);
  private readonly flashColor = paletteColor(HIT_FLASH_TOKEN).multiplyScalar(WAX_FLASH_BOOST);

  /** Placement: ground point and yaw of the row. */
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private yaw = 0;
  /** World centers of the hit spheres, x y z per candle. */
  private readonly hitPos = new Float32Array(MAX_CANDLES * 3);

  private readonly pos = new Vector3();
  private readonly size = new Vector3();
  private readonly turn = new Quaternion();
  private readonly matrix = new Matrix4();
  private readonly uv: SignUv = { offsetU: 0, offsetV: 0, scaleU: 0, scaleV: 0 };

  /** @param atlas Tests pass one on a stand in canvas. */
  constructor(atlas: SignAtlas = new SignAtlas()) {
    this.atlas = atlas;
    this.object.name = 'order-candles';

    this.shelf = new Mesh(new BoxGeometry(1, 1, 1), createShelfMaterial());
    this.shelf.name = 'candle-shelf';
    this.shelf.castShadow = true;
    this.shelf.receiveShadow = true;

    this.wax = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8), createWaxMaterial(), MAX_CANDLES);
    this.wax.name = 'candle-wax';
    // Creates the instance color buffer now, so `show` and the hit flash never allocate it.
    for (let i = 0; i < MAX_CANDLES; i++) this.wax.setColorAt(i, this.waxColor);
    this.flames = new InstancedMesh(new SphereGeometry(0.5, 6, 4), createFlameMaterial(), MAX_CANDLES);
    this.flames.name = 'candle-flames';

    const tagGeometry = new PlaneGeometry(1, 1);
    this.tagUv = new InstancedBufferAttribute(new Float32Array(MAX_CANDLES * 4), 4);
    tagGeometry.setAttribute('hlkSignUv', this.tagUv);
    this.tags = new InstancedMesh(tagGeometry, createWispSignMaterial(atlas), MAX_CANDLES);
    this.tags.name = 'candle-tags';

    for (const mesh of [this.wax, this.flames, this.tags]) {
      mesh.count = 0;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      // The row moves with `placeAt` and the flames change size; the bounds of the first frame would cull them wrongly.
      mesh.frustumCulled = false;
    }
    this.flames.instanceMatrix.setUsage(DynamicDrawUsage);
    this.object.add(this.shelf, this.wax, this.flames, this.tags);
    this.object.visible = false;
  }

  /** Candles in the row (0 when hidden). */
  get count(): number {
    return this.active;
  }

  get visible(): boolean {
    return this.object.visible;
  }

  /** How many candles are burning or lighting up. */
  get litCount(): number {
    let n = 0;
    for (let i = 0; i < this.active; i++) n += this.burning[i]!;
    return n;
  }

  /** True when the flame of pack item `item` burns or is lighting up. */
  isLit(item: number): boolean {
    return item >= 0 && item < this.active && this.burning[item] === 1;
  }

  /** Length of the shelf in meters for the current row (0 when hidden). */
  get rowWidth(): number {
    return this.active === 0 ? 0 : (this.active - 1) * CANDLE_SPACING + 2 * SHELF_MARGIN;
  }

  /**
   * Puts the row on the ground at (x, y, z), turned `yaw` radians around Y. With yaw 0 the tags face +Z,
   * toward a player who looks along -Z, and candle 1 is on the player's left.
   */
  placeAt(x: number, y: number, z: number, yaw = 0): void {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.yaw = yaw;
    this.object.position.set(x, y, z);
    this.object.rotation.set(0, yaw, 0);
    this.refreshHitSpheres();
  }

  /**
   * Presents the candles of one `order` question (requirement 9.3): one per item in pack order, every
   * candle out, each with a tag of its number and item text. Replaces any row shown before. Throws when
   * there are more than `MAX_CANDLES` items.
   */
  show(options: OrderCandlesShowOptions): void {
    const n = options.items.length;
    if (n > MAX_CANDLES) {
      throw new RangeError('At most ' + String(MAX_CANDLES) + ' candles can be shown.');
    }
    if (n === 0) {
      this.hide();
      return;
    }
    this.flashItem = -1;
    for (let i = 0; i < MAX_CANDLES; i++) {
      this.burning[i] = 0;
      this.level[i] = 0;
      this.flare[i] = 0;
      this.wax.setColorAt(i, this.waxColor);
      if (i >= n) {
        this.atlas.clearSlot(i);
        continue;
      }
      const layout = this.atlas.drawNumberedSign(i, String(i + 1), options.items[i]!, options.highContrast);
      signSlotUv(i, layout.widthPx, layout.heightPx, this.uv);
      this.tagUv.setXYZW(i, this.uv.offsetU, this.uv.offsetV, this.uv.scaleU, this.uv.scaleV);

      const x = this.candleX(i, n);
      this.size.set(WAX_RADIUS, WAX_HEIGHT, WAX_RADIUS);
      this.matrix.compose(this.pos.set(x, SHELF_HEIGHT + WAX_HEIGHT / 2, 0), this.turn.identity(), this.size);
      this.wax.setMatrixAt(i, this.matrix);

      this.size.set(layout.widthPx * TAG_METERS_PER_PX, layout.heightPx * TAG_METERS_PER_PX, 1);
      this.matrix.compose(this.pos.set(x, TAG_Y, SHELF_DEPTH / 2 + TAG_OFFSET), this.turn.identity(), this.size);
      this.tags.setMatrixAt(i, this.matrix);
    }
    this.atlas.commit();
    this.tagUv.needsUpdate = true;
    this.wax.instanceMatrix.needsUpdate = true;
    if (this.wax.instanceColor) this.wax.instanceColor.needsUpdate = true;
    this.tags.instanceMatrix.needsUpdate = true;

    this.shelf.scale.set((n - 1) * CANDLE_SPACING + 2 * SHELF_MARGIN, SHELF_HEIGHT, SHELF_DEPTH);
    this.shelf.position.set(0, SHELF_HEIGHT / 2, 0);

    this.active = n;
    this.clock = 0;
    this.wax.count = n;
    this.flames.count = n;
    this.tags.count = n;
    this.object.visible = true;
    this.refreshHitSpheres();
    this.writeFlames();
  }

  /**
   * The hit flash (requirement 24.1): the wax of candle `item` is drawn white through its instance color while
   * `on`, and goes back to mist when off. `Game` times it (0.1 s). One candle flashes at a time. A candle that
   * is not shown does nothing. Allocation free.
   */
  setHitFlash(item: number, on: boolean): void {
    if (!Number.isInteger(item) || item < 0 || item >= this.active) return;
    this.flashItem = on ? item : -1;
    this.wax.setColorAt(item, on ? this.flashColor : this.waxColor);
    if (this.wax.instanceColor) this.wax.instanceColor.needsUpdate = true;
  }

  /** The candle whose wax flashes now, or -1. */
  get flashingItem(): number {
    return this.flashItem;
  }

  /** Removes the row. */
  hide(): void {
    this.active = 0;
    this.clock = 0;
    this.flashItem = -1;
    this.burning.fill(0);
    this.level.fill(0);
    this.flare.fill(0);
    this.wax.count = 0;
    this.flames.count = 0;
    this.tags.count = 0;
    this.object.visible = false;
  }

  /**
   * Shows which candles are lit, from the puzzle's `lit` list (item indices in lighting order). A candle that
   * is newly in the list flares up; one that left the list (the undo of the most recently lit candle) goes
   * out. Entries that are not a candle of this row are ignored. Allocation free.
   */
  setLit(lit: readonly number[]): void {
    const n = this.active;
    for (let i = 0; i < n; i++) {
      let on = 0;
      for (let k = 0; k < lit.length; k++) {
        if (lit[k] === i) {
          on = 1;
          break;
        }
      }
      if (on === 1 && this.burning[i] === 0) this.flare[i] = 1;
      this.burning[i] = on;
    }
  }

  /**
   * Blows every candle out, as after a wrong answer (requirement 9.8). The caller puffs smoke at
   * `flamePosition` of each candle that was lit.
   * @returns True when at least one candle was lit.
   */
  reset(): boolean {
    let any = false;
    for (let i = 0; i < this.active; i++) {
      if (this.burning[i] === 1) any = true;
      this.burning[i] = 0;
      this.flare[i] = 0;
    }
    return any;
  }

  /** Grows and shrinks the flames toward their state, flares a new flame and flickers the lit ones. Allocation free. */
  update(simDt: number): void {
    if (this.active === 0) return;
    if (simDt > 0) {
      this.clock += simDt;
      const step = FLAME_RATE * simDt;
      const decay = FLARE_DECAY * simDt;
      for (let i = 0; i < this.active; i++) {
        const goal = this.burning[i]!;
        const level = this.level[i]!;
        this.level[i] = goal > level ? Math.min(goal, level + step) : Math.max(goal, level - step);
        const flare = this.flare[i]!;
        this.flare[i] = flare > decay ? flare - decay : 0;
      }
    }
    this.writeFlames();
  }

  /** Writes the flame instance matrices: the base stays on the wick, the height follows the flame size. */
  private writeFlames(): void {
    const n = this.active;
    for (let i = 0; i < n; i++) {
      const level = this.level[i]!;
      const flicker = level > 0 ? 1 + FLICKER * Math.sin(this.clock * FLICKER_SPEED + i * 1.7) : 1;
      const scale = level * (1 + FLARE_SIZE * this.flare[i]!) * flicker;
      const height = FLAME_HEIGHT * scale;
      const baseY = SHELF_HEIGHT + WAX_HEIGHT + WICK;
      this.size.set(FLAME_WIDTH * scale, height, FLAME_WIDTH * scale);
      this.matrix.compose(this.pos.set(this.candleX(i, n), baseY + height / 2, 0), this.turn.identity(), this.size);
      this.flames.setMatrixAt(i, this.matrix);
    }
    this.flames.instanceMatrix.needsUpdate = true;
  }

  /** Local x of candle `i` in a row of `n`: centered on the row, candle 0 at the left. */
  private candleX(i: number, n: number): number {
    return (i - (n - 1) / 2) * CANDLE_SPACING;
  }

  /** Recomputes the world centers of the hit spheres from the placement. */
  private refreshHitSpheres(): void {
    const n = this.active;
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    for (let i = 0; i < n; i++) {
      const lx = this.candleX(i, n);
      const k = i * 3;
      this.hitPos[k] = this.ox + lx * cos;
      this.hitPos[k + 1] = this.oy + HIT_CENTER_Y;
      this.hitPos[k + 2] = this.oz - lx * sin;
    }
  }

  /**
   * Writes the world position of the top of candle `item` (the flame) to `out`, for the smoke puff of a
   * blown out candle or a spark on a lit one.
   * @returns False when there is no such candle.
   */
  flamePosition(item: number, out: CandleOrigin): boolean {
    if (!Number.isInteger(item) || item < 0 || item >= this.active) return false;
    const k = item * 3;
    out.x = this.hitPos[k]!;
    out.y = this.oy + SHELF_HEIGHT + WAX_HEIGHT + WICK + FLAME_HEIGHT / 2;
    out.z = this.hitPos[k + 2]!;
    return true;
  }

  /**
   * Appends one sphere per candle to the target set (`TargetKind.Candle`, `ref` = item index, a digit key
   * target). The candles stay targets while shown, so the most recently lit one can be shot again to put it out.
   * Allocation free.
   */
  writeTargets(set: TargetSet): void {
    if (!this.object.visible) return;
    const n = this.active;
    for (let i = 0; i < n; i++) {
      const t = set.count;
      if (t >= MAX_TARGETS) return;
      const k = i * 3;
      set.x[t] = this.hitPos[k]!;
      set.y[t] = this.hitPos[k + 1]!;
      set.z[t] = this.hitPos[k + 2]!;
      set.radius[t] = CANDLE_HIT_RADIUS;
      set.kind[t] = TargetKind.Candle;
      set.ref[t] = i;
      set.answerTarget[t] = 1;
      set.onScreen[t] = 0;
      set.count = t + 1;
    }
  }

  /** The item index of target `index` when it is a candle of this row, or -1 (a miss, or another kind of target). */
  itemAt(set: TargetSet, index: number): number {
    if (index < 0 || index >= set.count || set.kind[index] !== TargetKind.Candle) return -1;
    const item = set.ref[index]!;
    return item < this.active ? item : -1;
  }

  /** Redraws the tags, for example once the parchment font has loaded. Needs the items of the shown row again. */
  refresh(options: OrderCandlesShowOptions): void {
    if (this.active === 0) return;
    const lit = this.burning.slice(0, this.active);
    const flames = this.level.slice(0, this.active);
    this.show(options);
    for (let i = 0; i < lit.length; i++) {
      this.burning[i] = lit[i]!;
      this.level[i] = flames[i]!;
    }
    this.writeFlames();
  }

  dispose(): void {
    // The toon materials are shared and cached; only geometry, the tag material and the atlas are ours.
    this.shelf.geometry.dispose();
    this.wax.geometry.dispose();
    this.flames.geometry.dispose();
    this.tags.geometry.dispose();
    this.tags.material.dispose();
    this.atlas.dispose();
  }
}
