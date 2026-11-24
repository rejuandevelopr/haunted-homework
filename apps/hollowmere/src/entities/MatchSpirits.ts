// The spirit chains (design 5.7, requirements 9.5, 9.6, 9.7 and 9.9): the mechanic of a `match` question.
// One left spirit and one right spirit per pair stand in two rows facing the player: the left spirits in the
// upper row in pack order, the right spirits in the lower row in the order the presenter gives (shuffled with
// the app generator). Each spirit is an instance of the Answer_Wisp body (the same geometry and toon material
// builders as `Wisps.ts`, mist colored, so the spirits read as pale cousins of the slime wisps) and holds a
// numbered parchment label with its text, drawn with `fillText` only, so pack text never runs as markup.
//
// Draw calls: three whatever the pair count. One instanced mesh of 16 bodies, one of 16 labels (each reads its
// slot of a sign atlas through a per instance UV attribute, like the Answer_Wisp signs) and one instanced mesh
// of 64 chain links. A binding is a chain of up to 8 links, and there are at most 8 bindings, so 64 links
// always suffice.
//
// Sign atlas slots: the spirits need up to 16 labels (8 pairs), more than the 8 slots of the wisp and candle
// atlases. The atlas canvas holds 16 slots (4 x 4), so this entity owns a third `SignAtlas` created with all 16
// (`SIGN_ATLAS_SLOTS`). Left spirit i uses slot i and right spirit j uses slot n + j (n = pairs), the same as
// their instance indices. The presenter may pass the candle row's atlas instead, if that was made with 16 slots,
// because an order and a match question are never on screen together; this entity redraws every slot it uses
// when a question is shown.
//
// Digit keys (requirement 9.9). A keyboard only player can follow one fixed order: the left spirits are keys 1
// to n from left to right, then the right spirits are keys n + 1 to 2n from left to right. The number on each
// label is its key and never changes while the question is shown. That works while every spirit has a key,
// that is up to 4 pairs (`MAX_DIGIT_KEYS` keys). With 5 to 8 pairs there are more spirits than keys, so the
// keys follow the step of the puzzle instead: while no left spirit is selected, keys 1 to n pick the Nth left
// spirit (select it or release its chain); while one is selected, keys 1 to n pick the Nth right spirit (chain
// it). Each label then shows the position of its spirit in its own row, which is the key of the active row.
// Every spirit stays shootable with the blaster at all times.
//
// The entity is a view. `rules/matchPuzzle` owns the puzzle (`shootLeft`, `shootRight`, `matchResponse`,
// `resetMatchPuzzle`); the presenter passes the new state to `setPuzzle` after every shot and calls `reset`
// after a wrong answer. A shot that only selects, binds or releases sends nothing to the kit: only a full
// `matchResponse` does. `show` runs when a question is presented and may allocate. `update`, `setPuzzle` and
// `writeTargets` run in the frame and allocate nothing.
import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type MeshToonMaterial,
} from 'three';
import { paletteColor } from '../render/palette';
import { getToonMaterial } from '../render/toonMaterials';
import { HIT_FLASH_TOKEN } from '../rules/hitFeedback';
import { MAX_TARGETS, TargetKind, fixedDigit, type TargetSet } from '../rules/hitscan';
import type { MatchPair, MatchPuzzle } from '../rules/matchPuzzle';
import { SIGN_ATLAS_SLOTS, signSlotUv, type SignUv } from '../rules/signAtlas';
import { SignAtlas } from './SignAtlas';
import { SIGN_FORWARD, SIGN_TOP_BELOW, WISP_BODY_RADIUS, buildWispBodyGeometry, createWispBodyMaterial, createWispSignMaterial } from './Wisps';

/** Most pairs of a kit `match` question (`matchQuestionSchema`: 2 to 8 pairs). */
export const MAX_SPIRIT_PAIRS = 8;
/** Spirits, and so labels and body instances, at the most: one left and one right per pair. */
export const MAX_SPIRITS = MAX_SPIRIT_PAIRS * 2;
/** Digit keys 1 to 8 (`InputRouter`). With at most this many spirits each one has its own key. */
export const MAX_DIGIT_KEYS = 8;
/** Chain links in the one instanced chain mesh: up to 8 bindings of up to 8 links. */
export const CHAIN_LINK_CAPACITY = 64;
export const LINKS_PER_CHAIN = CHAIN_LINK_CAPACITY / MAX_SPIRIT_PAIRS;
const MIN_LINKS = 3;
/** About this long a link is, along the chain, in meters. */
const LINK_PITCH = 0.32;
/** A link is this much longer than its pitch, so neighbours overlap like real links. */
const LINK_OVERLAP = 1.35;
const LINK_WIDTH = 0.2;
const LINK_DEPTH = 0.08;
/** A new chain grows from the left spirit to the right one over this many simulation seconds. */
export const CHAIN_GROW_SECONDS = 0.2;

/** Heights of the two rows above the ground at the anchor, in meters (body centers). */
export const LEFT_ROW_Y = 3;
export const RIGHT_ROW_Y = 1.5;
/** Distance between spirits of a row: wide for few pairs, down to `MIN_SPACING` for eight. */
export const MAX_SPACING = 1.6;
export const MIN_SPACING = 1.2;
const SPACING_BUDGET = 8.4;
/** A label is at most this much narrower than the spacing, so neighbouring labels never touch. */
const LABEL_GAP = 0.1;
/** The chains run in this plane in front of the bodies, behind the labels. */
const CHAIN_Z = 0.1;

/**
 * The hit sphere of a spirit: centered a little below the body (so a shot at the label under the face still
 * counts) and big enough to cover the head. Spheres of neighbours at `MIN_SPACING` do not overlap.
 */
export const SPIRIT_HIT_RADIUS = 0.55;
const HIT_DROP = 0.15;

/** The spirits bob up and down by this much, once every few seconds. */
const BOB = 0.05;
const BOB_SPEED = 1.7;
/** The selected left spirit swells by up to this share of its size, about 1.5 turns per second. */
export const SELECT_PULSE = 0.18;
const SELECT_PULSE_SPEED = 9;

/** The sign of a spirit when nothing is wrong: the instance color of an unbound and a bound spirit. */
const UNBOUND_TOKEN = 'mist';
const BOUND_TOKEN = 'slime';

const UP = new Vector3(0, 1, 0);

/** The items of one `match` question and the label style. */
export interface MatchSpiritsShowOptions {
  /** The pairs in pack order (1 to `MAX_SPIRIT_PAIRS`; none hides the spirits). Left spirit i shows `pairs[i].left`, right spirit j shows `pairs[j].right`. Drawn as plain text. */
  readonly pairs: readonly MatchPair[];
  /**
   * Where the right spirits stand: `rightOrder[p]` is the pair index of the right spirit at position `p`
   * from the left. A permutation of 0 to n - 1, shuffled by the presenter with the app generator. Default
   * is pack order. Throws `RangeError` when it is not a permutation.
   */
  readonly rightOrder?: readonly number[];
  /** The "High contrast answer signs" setting. */
  readonly highContrast: boolean;
}

/** A point in world space. A three.js `Vector3` fits. */
export interface SpiritOrigin {
  x: number;
  y: number;
  z: number;
}

/** Which row a spirit is in. */
export type SpiritSide = 'left' | 'right';

function toon(source: MeshLambertMaterial): MeshToonMaterial {
  const material = getToonMaterial(source);
  source.dispose();
  return material;
}

/** The shared toon chain: glowing slime links (magic, like the zone 3 concept), so they read at night. */
export function createChainMaterial(): MeshToonMaterial {
  return toon(new MeshLambertMaterial({ color: paletteColor('slime'), emissive: paletteColor('slime'), emissiveIntensity: 0.6 }));
}

/** Distance between the spirits of a row for `pairs` pairs. */
export function spiritSpacing(pairs: number): number {
  const wanted = pairs > 0 ? SPACING_BUDGET / pairs : MAX_SPACING;
  return Math.min(MAX_SPACING, Math.max(MIN_SPACING, wanted));
}

/** The number of chain links of a chain of `distance` meters (3 to 8). */
export function linksFor(distance: number): number {
  return Math.min(LINKS_PER_CHAIN, Math.max(MIN_LINKS, Math.round(distance / LINK_PITCH)));
}

export class MatchSpirits {
  /** Add this to the world scene. Hidden until `show`. */
  readonly object = new Group();
  readonly bodies: InstancedMesh<BufferGeometry, MeshToonMaterial>;
  readonly labels: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  readonly chains: InstancedMesh<BoxGeometry, MeshToonMaterial>;
  /** The sign atlas of the labels: 16 slots (`SIGN_ATLAS_SLOTS`). */
  readonly atlas: SignAtlas;

  private readonly labelUv: InstancedBufferAttribute;
  /** Pairs on screen (0 when hidden). */
  private active = 0;

  /** Local x of each instance (left i: instance i, right j: instance n + j), and its row's base y. */
  private readonly baseX = new Float32Array(MAX_SPIRITS);
  private readonly baseY = new Float32Array(MAX_SPIRITS);
  /** Current local y of each body, with the bob. */
  private readonly curY = new Float32Array(MAX_SPIRITS);
  /** The digit key of each instance (1 to 8), or 0 when the keys follow the step of the puzzle (5 to 8 pairs). */
  private readonly digitKey = new Uint8Array(MAX_SPIRITS);
  /** Label size in meters per instance. */
  private readonly labelW = new Float32Array(MAX_SPIRITS);
  private readonly labelH = new Float32Array(MAX_SPIRITS);
  /** World centers of the hit spheres, x y z per instance. */
  private readonly hitPos = new Float32Array(MAX_SPIRITS * 3);

  /** The puzzle as drawn: the selected left spirit (-1 none), and for each left spirit its right spirit (-1 none). */
  private selected = -1;
  private readonly boundRight = new Int8Array(MAX_SPIRIT_PAIRS).fill(-1);
  /** Whether right spirit j has a chain. */
  private readonly rightBound = new Uint8Array(MAX_SPIRIT_PAIRS);
  /** Seconds since each chain was bound. */
  private readonly chainAge = new Float32Array(MAX_SPIRIT_PAIRS);
  private clock = 0;

  /** Placement: ground point and yaw of the rows. */
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private cos = 1;
  private sin = 0;

  private readonly pos = new Vector3();
  private readonly size = new Vector3();
  private readonly from = new Vector3();
  private readonly dir = new Vector3();
  private readonly turn = new Quaternion();
  private readonly roll = new Quaternion();
  private readonly rollFlat = new Quaternion().setFromAxisAngle(UP, Math.PI / 2);
  private readonly identity = new Quaternion();
  private readonly matrix = new Matrix4();
  private readonly uv: SignUv = { offsetU: 0, offsetV: 0, scaleU: 0, scaleV: 0 };
  private readonly unboundColor = paletteColor(UNBOUND_TOKEN);
  private readonly boundColor = paletteColor(BOUND_TOKEN);
  private readonly selectColor = paletteColor('candle');
  private readonly pulseColor = paletteColor('pumpkin');
  private readonly color = new Color();
  private readonly flashColor = paletteColor(HIT_FLASH_TOKEN);
  /** The instance drawn white for the hit flash (requirement 24.1), or -1. Left i: i, right j: n + j. */
  private flashInstance = -1;

  /** @param atlas Needs 16 slots. Tests pass one on a stand in canvas. */
  constructor(atlas: SignAtlas = new SignAtlas(undefined, SIGN_ATLAS_SLOTS)) {
    if (atlas.slots < MAX_SPIRITS) {
      throw new RangeError('The spirit labels need a sign atlas with ' + String(MAX_SPIRITS) + ' slots.');
    }
    this.atlas = atlas;
    this.object.name = 'match-spirits';

    this.bodies = new InstancedMesh(buildWispBodyGeometry(), createWispBodyMaterial(), MAX_SPIRITS);
    this.bodies.name = 'spirit-bodies';
    // Creates the instance color buffer now, so `show` never allocates it.
    for (let i = 0; i < MAX_SPIRITS; i++) this.bodies.setColorAt(i, this.unboundColor);

    const labelGeometry = new PlaneGeometry(1, 1);
    this.labelUv = new InstancedBufferAttribute(new Float32Array(MAX_SPIRITS * 4), 4);
    labelGeometry.setAttribute('hlkSignUv', this.labelUv);
    this.labels = new InstancedMesh(labelGeometry, createWispSignMaterial(atlas), MAX_SPIRITS);
    this.labels.name = 'spirit-labels';

    // A unit box with its long side along Y; instance scale gives the link its size.
    this.chains = new InstancedMesh(new BoxGeometry(1, 1, 1), createChainMaterial(), CHAIN_LINK_CAPACITY);
    this.chains.name = 'spirit-chains';

    for (const mesh of [this.bodies, this.labels, this.chains]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      // The spirits bob and the chains move; the bounds of the first frame would cull them wrongly.
      mesh.frustumCulled = false;
    }
    this.object.add(this.bodies, this.labels, this.chains);
    this.object.visible = false;
  }

  /** Pairs shown: left spirits, and right spirits, each (0 when hidden). */
  get count(): number {
    return this.active;
  }

  get visible(): boolean {
    return this.object.visible;
  }

  /** Chain links drawn right now (at most `CHAIN_LINK_CAPACITY`). */
  get linkCount(): number {
    return this.chains.count;
  }

  /** The left spirit that is selected, or -1. */
  get selectedLeft(): number {
    return this.selected;
  }

  /** The right spirit chained to left spirit `left`, or -1 (also for an index that is not a left spirit). */
  rightBoundTo(left: number): number {
    return left >= 0 && left < this.active ? this.boundRight[left]! : -1;
  }

  /** Width of one row in meters, from the first to the last spirit center (0 when hidden). */
  get rowWidth(): number {
    return this.active === 0 ? 0 : (this.active - 1) * spiritSpacing(this.active);
  }

  /**
   * Puts the spirits on the ground at (x, y, z), turned `yaw` radians around Y. With yaw 0 the faces and
   * labels point to +Z, toward a player who looks along -Z, and the first spirit of each row is on the
   * player's left.
   */
  placeAt(x: number, y: number, z: number, yaw = 0): void {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.object.position.set(x, y, z);
    this.object.rotation.set(0, yaw, 0);
    this.writeFrame();
  }

  /**
   * Presents the spirits of one `match` question (requirement 9.5): one left and one right spirit per pair,
   * each with a numbered label, nothing selected and no chains. Replaces any spirits shown before. Throws when
   * there are more than `MAX_SPIRIT_PAIRS` pairs or `rightOrder` is not a permutation.
   */
  show(options: MatchSpiritsShowOptions): void {
    const n = options.pairs.length;
    if (n > MAX_SPIRIT_PAIRS) {
      throw new RangeError('At most ' + String(MAX_SPIRIT_PAIRS) + ' pairs can be shown.');
    }
    if (n === 0) {
      this.hide();
      return;
    }
    const order = options.rightOrder ?? Array.from({ length: n }, (_, p) => p);
    if (!isPermutation(order, n)) {
      throw new RangeError('rightOrder must list every pair index from 0 to ' + String(n - 1) + ' once.');
    }
    const spacing = spiritSpacing(n);
    const maxLabelWidth = spacing - LABEL_GAP;
    for (let i = 0; i < MAX_SPIRITS; i++) {
      if (i >= 2 * n) this.atlas.clearSlot(i);
    }
    // One fixed key per spirit when every spirit has a key: left spirits 1 to n, right spirits n + 1 to 2n.
    const fixedKeys = 2 * n <= MAX_DIGIT_KEYS;
    this.digitKey.fill(0);
    const draw = (instance: number, position: number, text: string, y: number, key: number): void => {
      this.digitKey[instance] = fixedKeys ? key : 0;
      const layout = this.atlas.drawNumberedSign(instance, String(fixedKeys ? key : position + 1), text, options.highContrast);
      // Keep the readable text height unless the label would be wider than the spacing allows.
      const metersPerPx = Math.min(layout.metersPerPx, maxLabelWidth / layout.widthPx);
      this.labelW[instance] = layout.widthPx * metersPerPx;
      this.labelH[instance] = layout.heightPx * metersPerPx;
      signSlotUv(instance, layout.widthPx, layout.heightPx, this.uv, this.atlas.slots);
      this.labelUv.setXYZW(instance, this.uv.offsetU, this.uv.offsetV, this.uv.scaleU, this.uv.scaleV);
      this.baseX[instance] = (position - (n - 1) / 2) * spacing;
      this.baseY[instance] = y;
    };
    for (let i = 0; i < n; i++) draw(i, i, options.pairs[i]!.left, LEFT_ROW_Y, i + 1);
    for (let p = 0; p < n; p++) {
      const j = order[p]!;
      draw(n + j, p, options.pairs[j]!.right, RIGHT_ROW_Y, n + p + 1);
    }
    this.atlas.commit();
    this.labelUv.needsUpdate = true;

    this.active = n;
    this.clock = 0;
    this.selected = -1;
    this.flashInstance = -1;
    this.boundRight.fill(-1);
    this.rightBound.fill(0);
    this.chainAge.fill(0);
    this.bodies.count = 2 * n;
    this.labels.count = 2 * n;
    this.object.visible = true;
    this.applyColors();
    this.writeFrame();
  }

  /** Removes the spirits and the chains. */
  hide(): void {
    this.active = 0;
    this.clock = 0;
    this.selected = -1;
    this.flashInstance = -1;
    this.boundRight.fill(-1);
    this.rightBound.fill(0);
    this.chainAge.fill(0);
    this.bodies.count = 0;
    this.labels.count = 0;
    this.chains.count = 0;
    this.object.visible = false;
  }

  /**
   * Shows the puzzle state from `rules/matchPuzzle`: the selected left spirit pulses, a bound pair is joined
   * by a chain that grows from its left spirit, a released chain is gone at once (requirement 9.7). A state
   * whose size is not the number of pairs shown is ignored. Allocation free.
   */
  setPuzzle(puzzle: MatchPuzzle): void {
    const n = this.active;
    if (n === 0 || puzzle.boundRight.length !== n) return;
    const selected = puzzle.selectedLeft;
    this.selected = selected !== null && selected >= 0 && selected < n ? selected : -1;
    this.rightBound.fill(0);
    for (let l = 0; l < n; l++) {
      const entry = puzzle.boundRight[l];
      const r = entry !== null && entry !== undefined && entry >= 0 && entry < n ? entry : -1;
      if (r !== this.boundRight[l]) this.chainAge[l] = 0;
      this.boundRight[l] = r;
      if (r >= 0) this.rightBound[r] = 1;
    }
    this.applyColors();
    this.writeFrame();
  }

  /**
   * Releases every chain and clears the selection, as after a wrong answer (requirement 9.8). The presenter
   * keeps its own `MatchPuzzle` and resets it with `resetMatchPuzzle`.
   * @returns True when there was a chain or a selection to clear.
   */
  reset(): boolean {
    let any = this.selected >= 0;
    for (let l = 0; l < this.active; l++) if (this.boundRight[l]! >= 0) any = true;
    this.selected = -1;
    this.boundRight.fill(-1);
    this.rightBound.fill(0);
    this.chainAge.fill(0);
    this.applyColors();
    this.writeFrame();
    return any;
  }

  /** Bobs the spirits, pulses the selected one and grows new chains, on simulation time. Allocation free. */
  update(simDt: number): void {
    if (this.active === 0) return;
    if (simDt > 0) {
      this.clock += simDt;
      for (let l = 0; l < this.active; l++) {
        if (this.boundRight[l]! >= 0) this.chainAge[l] = this.chainAge[l]! + simDt;
      }
    }
    if (this.selected >= 0) this.writeSelectionColor();
    this.writeFrame();
  }

  /**
   * The hit flash (requirement 24.1): spirit `pair` of the left row (or the right row with `right`) is drawn white
   * through its instance color while `on`, and goes back to its puzzle color when off. `Game` times it (0.1 s).
   * One spirit flashes at a time. A spirit that is not shown does nothing. Allocation free.
   */
  setHitFlash(right: boolean, pair: number, on: boolean): void {
    const n = this.active;
    if (!Number.isInteger(pair) || pair < 0 || pair >= n) return;
    const instance = right ? n + pair : pair;
    this.flashInstance = on ? instance : -1;
    this.applyColors();
  }

  /** The instance colors from the puzzle: mist, slime for a bound spirit. The selected one is colored by the pulse. */
  private applyColors(): void {
    const n = this.active;
    for (let i = 0; i < n; i++) {
      this.bodies.setColorAt(i, this.boundRight[i]! >= 0 ? this.boundColor : this.unboundColor);
      this.bodies.setColorAt(n + i, this.rightBound[i] === 1 ? this.boundColor : this.unboundColor);
    }
    if (this.selected >= 0) this.writeSelectionColor();
    else this.writeFlashColor();
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
  }

  /** Candle to pumpkin with the pulse, on the selected spirit. The white of the hit flash wins over it. */
  private writeSelectionColor(): void {
    const wave = 0.5 + 0.5 * Math.sin(this.clock * SELECT_PULSE_SPEED);
    this.bodies.setColorAt(this.selected, this.color.copy(this.selectColor).lerp(this.pulseColor, wave));
    this.writeFlashColor();
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
  }

  /** The spirit that flashes is white. */
  private writeFlashColor(): void {
    if (this.flashInstance >= 0) this.bodies.setColorAt(this.flashInstance, this.flashColor);
  }

  /** Writes the body, label and hit sphere of every spirit, then the chain links. */
  private writeFrame(): void {
    const n = this.active;
    if (n === 0) return;
    const wave = 0.5 + 0.5 * Math.sin(this.clock * SELECT_PULSE_SPEED);
    for (let i = 0; i < 2 * n; i++) {
      const y = this.baseY[i]! + BOB * Math.sin(this.clock * BOB_SPEED + i * 1.3);
      this.curY[i] = y;
      const x = this.baseX[i]!;
      const scale = i === this.selected ? 1 + SELECT_PULSE * wave : 1;
      this.size.set(scale, scale, scale);
      this.matrix.compose(this.pos.set(x, y, 0), this.identity, this.size);
      this.bodies.setMatrixAt(i, this.matrix);

      // The label hangs below the body like the sign of an Answer_Wisp.
      const w = this.labelW[i]!;
      const h = this.labelH[i]!;
      this.size.set(w, h, 1);
      this.matrix.compose(this.pos.set(x, y - SIGN_TOP_BELOW - h / 2, SIGN_FORWARD), this.identity, this.size);
      this.labels.setMatrixAt(i, this.matrix);

      const k = i * 3;
      this.hitPos[k] = this.ox + x * this.cos;
      this.hitPos[k + 1] = this.oy + y - HIT_DROP;
      this.hitPos[k + 2] = this.oz - x * this.sin;
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.labels.instanceMatrix.needsUpdate = true;
    this.writeChains();
  }

  /** One chain per bound left spirit, from the bottom of its label to the top of its right spirit's head. */
  private writeChains(): void {
    const n = this.active;
    let link = 0;
    for (let l = 0; l < n; l++) {
      const r = this.boundRight[l]!;
      if (r < 0) continue;
      const right = n + r;
      const from = this.from.set(this.baseX[l]!, this.curY[l]! - SIGN_TOP_BELOW - this.labelH[l]!, CHAIN_Z);
      const dir = this.dir.set(this.baseX[right]!, this.curY[right]! + WISP_BODY_RADIUS * 1.05, CHAIN_Z).sub(from);
      const distance = dir.length();
      if (distance < 1e-4) continue;
      dir.multiplyScalar(1 / distance);
      this.turn.setFromUnitVectors(UP, dir);
      const links = linksFor(distance);
      const grown = this.chainAge[l]! >= CHAIN_GROW_SECONDS ? 1 : this.chainAge[l]! / CHAIN_GROW_SECONDS;
      const shown = Math.ceil(links * grown);
      const length = (distance / links) * LINK_OVERLAP;
      for (let k = 0; k < shown && link < CHAIN_LINK_CAPACITY; k++) {
        const along = ((k + 0.5) / links) * distance;
        this.pos.set(from.x + dir.x * along, from.y + dir.y * along, from.z + dir.z * along);
        // Every other link is turned a quarter round, like the links of a real chain.
        this.roll.copy(this.turn);
        if (k % 2 === 1) this.roll.multiply(this.rollFlat);
        this.size.set(LINK_WIDTH, length, LINK_DEPTH);
        this.matrix.compose(this.pos, this.roll, this.size);
        this.chains.setMatrixAt(link, this.matrix);
        link += 1;
      }
    }
    this.chains.count = link;
    this.chains.instanceMatrix.needsUpdate = true;
  }

  /**
   * Writes the world position of the body of a spirit to `out`, for the burst of a bound pair or a puff.
   * @param side `left` for left spirit `pair`, `right` for the right spirit that carries `pairs[pair].right`.
   * @returns False when there is no such spirit.
   */
  spiritPosition(side: SpiritSide, pair: number, out: SpiritOrigin): boolean {
    if (!Number.isInteger(pair) || pair < 0 || pair >= this.active) return false;
    const k = (side === 'left' ? pair : this.active + pair) * 3;
    out.x = this.hitPos[k]!;
    out.y = this.hitPos[k + 1]! + HIT_DROP;
    out.z = this.hitPos[k + 2]!;
    return true;
  }

  /**
   * Appends one sphere per spirit to the target set: `TargetKind.LeftSpirit` or `TargetKind.RightSpirit`, `ref`
   * = pair index. Every spirit is shootable. With up to 4 pairs every spirit answers its own fixed digit key (left
   * 1 to n, right n + 1 to 2n). With more pairs only the row of the current step is a digit key target: the left
   * spirits while no left spirit is selected, the right spirits while one is (see the file header). Allocation free.
   */
  writeTargets(set: TargetSet): void {
    if (!this.object.visible) return;
    const n = this.active;
    const leftKeys = this.selected < 0 ? 1 : 0;
    for (let i = 0; i < 2 * n; i++) {
      const t = set.count;
      if (t >= MAX_TARGETS) return;
      const isLeft = i < n;
      const k = i * 3;
      set.x[t] = this.hitPos[k]!;
      set.y[t] = this.hitPos[k + 1]!;
      set.z[t] = this.hitPos[k + 2]!;
      set.radius[t] = SPIRIT_HIT_RADIUS;
      set.kind[t] = isLeft ? TargetKind.LeftSpirit : TargetKind.RightSpirit;
      set.ref[t] = isLeft ? i : i - n;
      const key = this.digitKey[i]!;
      set.answerTarget[t] = key > 0 ? fixedDigit(key) : isLeft ? leftKeys : 1 - leftKeys;
      set.onScreen[t] = 0;
      set.count = t + 1;
    }
  }

  /** The left spirit (pair index) of target `index`, or -1 (a miss, or another kind of target). */
  leftAt(set: TargetSet, index: number): number {
    if (index < 0 || index >= set.count || set.kind[index] !== TargetKind.LeftSpirit) return -1;
    const pair = set.ref[index]!;
    return pair < this.active ? pair : -1;
  }

  /** The right spirit (pair index) of target `index`, or -1 (a miss, or another kind of target). */
  rightAt(set: TargetSet, index: number): number {
    if (index < 0 || index >= set.count || set.kind[index] !== TargetKind.RightSpirit) return -1;
    const pair = set.ref[index]!;
    return pair < this.active ? pair : -1;
  }

  /** Redraws the labels, for example once the parchment font has loaded. Needs the options of the shown spirits again. */
  refresh(options: MatchSpiritsShowOptions): void {
    if (this.active === 0) return;
    const selected = this.selected;
    const bound = this.boundRight.slice(0, this.active);
    const ages = this.chainAge.slice(0, this.active);
    const clock = this.clock;
    this.show(options);
    this.clock = clock;
    this.selected = selected;
    for (let l = 0; l < bound.length; l++) {
      const r = bound[l]!;
      this.boundRight[l] = r;
      if (r >= 0) this.rightBound[r] = 1;
      this.chainAge[l] = ages[l]!;
    }
    this.applyColors();
    this.writeFrame();
  }

  dispose(): void {
    // The toon materials are shared and cached; only the geometries, the label material and the atlas are ours.
    this.bodies.geometry.dispose();
    this.labels.geometry.dispose();
    this.labels.material.dispose();
    this.chains.geometry.dispose();
    this.atlas.dispose();
  }
}

function isPermutation(order: readonly number[], n: number): boolean {
  if (order.length !== n) return false;
  const seen = new Uint8Array(n);
  for (const value of order) {
    if (!Number.isInteger(value) || value < 0 || value >= n || seen[value] === 1) return false;
    seen[value] = 1;
  }
  return true;
}
