// The rune altar (design 5.5, requirements 9.1 and 9.2): the stone keypad of a `numeric` question.
// A tilted stone panel shows a slate display above a keypad face with 14 rune keys (0 to 9, "/", ".",
// space and enter), each drawn on one canvas texture. A small portable altar of plinth, column and two
// candle stubs stands under the panel. In the Crypt the altar is part of the layout, so there the body is
// hidden (`setPortable(false)`) and only the keypad face and the slate show.
//
// Three draw calls: one merged toon body, the keypad face and the slate. The keypad texture is redrawn only when a key
// lights or goes out, the slate only when the typed text changes. Typed text is drawn with `fillText`,
// so it never runs as markup. The altar never reads input and never edits the text: `rules/numericEntry`
// owns the typing, the presenter passes the text here with `setText` and the key with `press`.
// `update` allocates nothing.
import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type BufferGeometry,
  type MeshToonMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, paletteColor, type PaletteToken } from '../render/palette';
import { getToonMaterial } from '../render/toonMaterials';
import type { PixelRect } from '../rules/signAtlas';
import { scrollFont } from '../rules/worldScroll';

/** The canvas calls the altar uses. A browser `CanvasRenderingContext2D` fits. */
export type RuneContext2D = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineJoin'
  | 'lineCap'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
  | 'clearRect'
  | 'fillRect'
  | 'strokeRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'stroke'
  | 'fillText'
  | 'measureText'
>;

/** A canvas the altar can draw on: an `HTMLCanvasElement`, or a stand in for tests. */
export interface RuneCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): RuneContext2D | null;
}

// ---- The keypad layout (pure numbers) ----

/** What a key does, for its look. */
export type RuneKeyKind = 'digit' | 'symbol' | 'enter';

export interface RuneKey {
  /** The `KeyboardEvent.key` value this key stands for: "0" to "9", "/", ".", " " or "Enter". */
  readonly key: string;
  /** Column (0 to 3), row (0 to 3) and width in columns of the key on the 4 by 4 grid. */
  readonly col: number;
  readonly row: number;
  readonly span: number;
  readonly kind: RuneKeyKind;
}

/** The 14 rune keys, laid out like a phone keypad with the zero and the enter key as wide keys on the bottom row. */
export const RUNE_KEYS: readonly RuneKey[] = [
  { key: '7', col: 0, row: 0, span: 1, kind: 'digit' },
  { key: '8', col: 1, row: 0, span: 1, kind: 'digit' },
  { key: '9', col: 2, row: 0, span: 1, kind: 'digit' },
  { key: '/', col: 3, row: 0, span: 1, kind: 'symbol' },
  { key: '4', col: 0, row: 1, span: 1, kind: 'digit' },
  { key: '5', col: 1, row: 1, span: 1, kind: 'digit' },
  { key: '6', col: 2, row: 1, span: 1, kind: 'digit' },
  { key: '.', col: 3, row: 1, span: 1, kind: 'symbol' },
  { key: '1', col: 0, row: 2, span: 1, kind: 'digit' },
  { key: '2', col: 1, row: 2, span: 1, kind: 'digit' },
  { key: '3', col: 2, row: 2, span: 1, kind: 'digit' },
  { key: ' ', col: 3, row: 2, span: 1, kind: 'symbol' },
  { key: '0', col: 0, row: 3, span: 2, kind: 'digit' },
  { key: 'Enter', col: 2, row: 3, span: 2, kind: 'enter' },
];

/** The keypad canvas, made once. */
export const KEYPAD_CANVAS_PX = 512;
const KEYPAD_MARGIN_PX = 16;
const KEYPAD_GAP_PX = 12;
const KEYPAD_CELL_PX = (KEYPAD_CANVAS_PX - 2 * KEYPAD_MARGIN_PX - 3 * KEYPAD_GAP_PX) / 4;

/** The pixel rectangle of every key on the keypad canvas, in `RUNE_KEYS` order. Computed once. */
export const RUNE_KEY_RECTS: readonly PixelRect[] = RUNE_KEYS.map((k) => ({
  x: KEYPAD_MARGIN_PX + k.col * (KEYPAD_CELL_PX + KEYPAD_GAP_PX),
  y: KEYPAD_MARGIN_PX + k.row * (KEYPAD_CELL_PX + KEYPAD_GAP_PX),
  width: k.span * KEYPAD_CELL_PX + (k.span - 1) * KEYPAD_GAP_PX,
  height: KEYPAD_CELL_PX,
}));

/** The index in `RUNE_KEYS` of a `KeyboardEvent.key` value, or -1 when the keypad has no such key (for example Backspace). */
export function runeKeyIndex(key: string): number {
  for (let i = 0; i < RUNE_KEYS.length; i++) {
    if (RUNE_KEYS[i]!.key === key) return i;
  }
  return -1;
}

/** The slate display canvas, made once. */
export const SLATE_CANVAS_WIDTH_PX = 512;
export const SLATE_CANVAS_HEIGHT_PX = 156;

/** A pressed key stays lit this many seconds. */
export const KEY_LIT_SECONDS = 0.18;

const BORDER_PX = 6;
const SLATE_FONT_PX = 88;
const SLATE_TEXT_MAX_PX = 440;
const KEY_FONT_PX = 76;
const ENTER_FONT_PX = 52;
const SLATE_CARET_WIDTH_PX = 12;
const SLATE_CARET_HEIGHT_PX = 80;

/** Palette tokens (art-style.md): stone-blue keys with bone runes, a pumpkin lit key, a night-navy slate with bone text. */
const KEY_STYLE = {
  face: 'ink-night',
  digit: 'stone-blue',
  symbol: 'dusk-teal',
  enter: 'slime',
  lit: 'pumpkin',
  litGlyph: 'ink',
  glyph: 'bone',
  enterGlyph: 'ink',
  border: 'ink',
} as const satisfies Record<string, PaletteToken>;

const SLATE_STYLE = {
  fill: 'night-navy',
  border: 'mist',
  outline: 'ink',
  text: 'bone',
  caret: 'pumpkin',
} as const satisfies Record<string, PaletteToken>;

// ---- World size and shape ----

/** The panel leans back by this angle, so the face reads from eye height. */
export const PANEL_TILT = 0.3;
const PANEL_WIDTH = 1.3;
const PANEL_HEIGHT = 1.72;
const PANEL_DEPTH = 0.14;
/** Height of the panel center above the ground. */
const PANEL_Y = 1.25;
/** World size of the keypad face (square) and of the slate, and where each sits on the panel. */
export const KEYPAD_SIZE_METERS = 1.1;
export const SLATE_WIDTH_METERS = 1.1;
export const SLATE_HEIGHT_METERS = (SLATE_WIDTH_METERS * SLATE_CANVAS_HEIGHT_PX) / SLATE_CANVAS_WIDTH_PX;
const SLATE_PANEL_Y = PANEL_HEIGHT / 2 - 0.1 - SLATE_HEIGHT_METERS / 2;
const KEYPAD_PANEL_Y = PANEL_HEIGHT / 2 - 0.1 - SLATE_HEIGHT_METERS - 0.08 - KEYPAD_SIZE_METERS / 2;
/** The planes float this far in front of the panel slab. */
const FACE_OFFSET = PANEL_DEPTH / 2 + 0.004;

const BODY_FALLBACK_NAME = 'toon:rune-altar';

function paint(geometry: BufferGeometry, token: PaletteToken): BufferGeometry {
  const count = geometry.getAttribute('position').count;
  const color = paletteColor(token);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/**
 * The portable altar body in model space (+Z toward the player, the ground at y = 0): a stone-blue
 * plinth and a column behind the keypad face, the night-navy slab the panel planes lie on, and two candle stubs with flames.
 * Merged into one geometry with vertex colors. About 200 triangles.
 */
export function buildRuneAltarGeometry(): BufferGeometry {
  const pieces: BufferGeometry[] = [
    paint(new BoxGeometry(1.5, 0.25, 1.0).translate(0, 0.125, 0.1), 'stone-blue'),
    // The column stands behind the keypad face (its front is at z 0.15), so it never covers the 0 and ENTER row.
    paint(new BoxGeometry(1.1, 0.5, 0.4).translate(0, 0.5, -0.05), 'stone-blue'),
    paint(new BoxGeometry(PANEL_WIDTH, PANEL_HEIGHT, PANEL_DEPTH).rotateX(-PANEL_TILT).translate(0, PANEL_Y, 0), 'night-navy'),
  ];
  for (const side of [-1, 1]) {
    pieces.push(paint(new CylinderGeometry(0.045, 0.05, 0.22, 8).translate(side * 0.6, 0.36, 0.4), 'bone'));
    pieces.push(paint(new ConeGeometry(0.035, 0.1, 6).translate(side * 0.6, 0.52, 0.4), 'candle'));
  }
  const merged = mergeGeometries(pieces, false);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error('Rune altar parts could not be merged.');
  merged.computeBoundingSphere();
  return merged;
}

/** The altar body material: the shared toon setup with vertex colors and an identity tint. */
export function createRuneAltarMaterial(): MeshToonMaterial {
  const source = new MeshLambertMaterial({ vertexColors: true });
  const material = getToonMaterial(source);
  source.dispose();
  material.name = BODY_FALLBACK_NAME;
  // The vertex colors carry the palette colors, so the tint is the identity.
  material.color.setScalar(1);
  return material;
}

function createCanvas(): RuneCanvas {
  return document.createElement('canvas');
}

function createTexture(canvas: RuneCanvas, name: string): CanvasTexture {
  // The canvas element is a valid texture image; the stand in for tests is never uploaded.
  const texture = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
  texture.name = name;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createFace(texture: CanvasTexture, width: number, height: number, name: string): Mesh<PlaneGeometry, MeshBasicMaterial> {
  // Unlit and unfogged, so the runes read at night from across the street.
  const material = new MeshBasicMaterial({ name, map: texture, fog: false });
  const mesh = new Mesh(new PlaneGeometry(width, height), material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

// Font strings, made once so redraws build no strings.
const KEY_FONT = scrollFont(KEY_FONT_PX);
const ENTER_FONT = scrollFont(ENTER_FONT_PX);
const SLATE_FONT = scrollFont(SLATE_FONT_PX);

export class RuneAltar {
  /** Add this to the world scene. Hidden until `show`. */
  readonly object = new Group();
  /** The portable altar (plinth, column, slab, candles). One toon draw call. */
  readonly body: Mesh<BufferGeometry, MeshToonMaterial>;
  /** The keypad face with the 14 rune keys. */
  readonly keypad: Mesh<PlaneGeometry, MeshBasicMaterial>;
  /** The slate display with the typed text. */
  readonly slate: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly keypadTexture: CanvasTexture;
  readonly slateTexture: CanvasTexture;

  private readonly keypadContext: RuneContext2D;
  private readonly slateContext: RuneContext2D;
  private typed = '';
  /** Index in `RUNE_KEYS` of the lit key, or -1. */
  private litIndex = -1;
  private litLeft = 0;

  /** @param keypadCanvas @param slateCanvas Tests pass stand ins. */
  constructor(keypadCanvas: RuneCanvas = createCanvas(), slateCanvas: RuneCanvas = createCanvas()) {
    keypadCanvas.width = KEYPAD_CANVAS_PX;
    keypadCanvas.height = KEYPAD_CANVAS_PX;
    slateCanvas.width = SLATE_CANVAS_WIDTH_PX;
    slateCanvas.height = SLATE_CANVAS_HEIGHT_PX;
    const keypadContext = keypadCanvas.getContext('2d');
    const slateContext = slateCanvas.getContext('2d');
    if (!keypadContext || !slateContext) throw new Error('The rune altar needs a 2D canvas.');
    this.keypadContext = keypadContext;
    this.slateContext = slateContext;
    this.keypadTexture = createTexture(keypadCanvas, 'rune-altar-keypad');
    this.slateTexture = createTexture(slateCanvas, 'rune-altar-slate');

    this.object.name = 'rune-altar';
    this.body = new Mesh(buildRuneAltarGeometry(), createRuneAltarMaterial());
    this.body.name = 'rune-altar-body';
    this.body.castShadow = true;
    this.body.receiveShadow = true;

    this.keypad = createFace(this.keypadTexture, KEYPAD_SIZE_METERS, KEYPAD_SIZE_METERS, 'rune-altar-keypad');
    this.slate = createFace(this.slateTexture, SLATE_WIDTH_METERS, SLATE_HEIGHT_METERS, 'rune-altar-slate');
    // The panel planes sit on the tilted slab; the body carries the same slab, so they share its tilt.
    const panel = new Group();
    panel.name = 'rune-altar-panel';
    panel.position.set(0, PANEL_Y, 0);
    panel.rotation.x = -PANEL_TILT;
    this.keypad.position.set(0, KEYPAD_PANEL_Y, FACE_OFFSET);
    this.slate.position.set(0, SLATE_PANEL_Y, FACE_OFFSET);
    panel.add(this.keypad, this.slate);

    this.object.add(this.body, panel);
    this.object.visible = false;
    this.drawKeypad();
    this.drawSlate();
  }

  /** The text on the slate. */
  get text(): string {
    return this.typed;
  }

  /** Index in `RUNE_KEYS` of the key that is lit, or -1. */
  get litKey(): number {
    return this.litIndex;
  }

  /** True while the portable body shows. */
  get portable(): boolean {
    return this.body.visible;
  }

  get visible(): boolean {
    return this.object.visible;
  }

  /**
   * Puts the altar on the ground at (x, y, z), turned `yaw` radians around Y. With yaw 0 the keypad
   * faces +Z, toward a player who looks along -Z.
   */
  placeAt(x: number, y: number, z: number, yaw = 0): void {
    this.object.position.set(x, y, z);
    this.object.rotation.set(0, yaw, 0);
  }

  /** Shows the portable body (a small altar at a station anchor), or only the keypad and slate (the Crypt altar is in the layout). */
  setPortable(portable: boolean): void {
    this.body.visible = portable;
  }

  show(): void {
    this.object.visible = true;
  }

  hide(): void {
    this.object.visible = false;
  }

  /**
   * Shows `text` on the slate, exactly as typed. Redraws only when it changed. Pack and player text is
   * only ever drawn with `fillText`.
   */
  setText(text: string): void {
    if (text === this.typed) return;
    this.typed = text;
    this.drawSlate();
  }

  /**
   * Lights the key for a `KeyboardEvent.key` value for `KEY_LIT_SECONDS` (requirement 9.1). Keys the
   * pad does not show, such as Backspace, light nothing.
   * @returns True when a key lit.
   */
  press(key: string): boolean {
    const index = runeKeyIndex(key);
    if (index < 0) return false;
    const changed = index !== this.litIndex;
    this.litIndex = index;
    this.litLeft = KEY_LIT_SECONDS;
    if (changed) this.drawKeypad();
    return true;
  }

  /** Clears the slate and puts every key out, as after a wrong answer (requirement 9.8). */
  clear(): void {
    this.typed = '';
    this.litIndex = -1;
    this.litLeft = 0;
    this.drawKeypad();
    this.drawSlate();
  }

  /** Puts the lit key out after `KEY_LIT_SECONDS`. Allocation free; redraws only when the key goes out. */
  update(dt: number): void {
    if (this.litIndex < 0) return;
    this.litLeft -= dt;
    if (this.litLeft <= 0) {
      this.litIndex = -1;
      this.litLeft = 0;
      this.drawKeypad();
    }
  }

  /** Redraws both canvases, for example once the parchment font has loaded. */
  refresh(): void {
    this.drawKeypad();
    this.drawSlate();
  }

  private drawKeypad(): void {
    const ctx = this.keypadContext;
    ctx.clearRect(0, 0, KEYPAD_CANVAS_PX, KEYPAD_CANVAS_PX);
    ctx.fillStyle = PALETTE[KEY_STYLE.face];
    ctx.fillRect(0, 0, KEYPAD_CANVAS_PX, KEYPAD_CANVAS_PX);
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < RUNE_KEYS.length; i++) {
      const key = RUNE_KEYS[i]!;
      const rect = RUNE_KEY_RECTS[i]!;
      const lit = i === this.litIndex;
      ctx.fillStyle = PALETTE[lit ? KEY_STYLE.lit : KEY_STYLE[key.kind]];
      ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      ctx.lineWidth = BORDER_PX;
      ctx.strokeStyle = PALETTE[KEY_STYLE.border];
      ctx.strokeRect(rect.x + BORDER_PX / 2, rect.y + BORDER_PX / 2, rect.width - BORDER_PX, rect.height - BORDER_PX);
      const glyph = PALETTE[lit ? KEY_STYLE.litGlyph : key.kind === 'enter' ? KEY_STYLE.enterGlyph : KEY_STYLE.glyph];
      this.drawGlyph(ctx, key, rect, glyph);
    }
    this.keypadTexture.needsUpdate = true;
  }

  /** The rune of one key: its character as text, a square dot for ".", an open box for the space and "ENTER" for enter. */
  private drawGlyph(ctx: RuneContext2D, key: RuneKey, rect: PixelRect, color: string): void {
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (key.key === '.') {
      ctx.fillRect(cx - 9, cy - 9, 18, 18);
    } else if (key.key === ' ') {
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy - 8);
      ctx.lineTo(cx - 24, cy + 12);
      ctx.lineTo(cx + 24, cy + 12);
      ctx.lineTo(cx + 24, cy - 8);
      ctx.stroke();
    } else if (key.kind === 'enter') {
      ctx.font = ENTER_FONT;
      ctx.fillText('ENTER', cx, cy, rect.width - 2 * BORDER_PX - 24);
    } else {
      ctx.font = KEY_FONT;
      ctx.fillText(key.key, cx, cy, rect.width - 2 * BORDER_PX - 16);
    }
  }

  private drawSlate(): void {
    const ctx = this.slateContext;
    const w = SLATE_CANVAS_WIDTH_PX;
    const h = SLATE_CANVAS_HEIGHT_PX;
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = 'miter';
    ctx.fillStyle = PALETTE[SLATE_STYLE.fill];
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = BORDER_PX;
    ctx.strokeStyle = PALETTE[SLATE_STYLE.border];
    ctx.strokeRect(BORDER_PX / 2, BORDER_PX / 2, w - BORDER_PX, h - BORDER_PX);
    ctx.lineWidth = 4;
    ctx.strokeStyle = PALETTE[SLATE_STYLE.outline];
    ctx.strokeRect(BORDER_PX + 2, BORDER_PX + 2, w - 2 * BORDER_PX - 4, h - 2 * BORDER_PX - 4);

    // The typed text, centered, with a caret after it. A line too wide is squeezed sideways by `maxWidth`.
    ctx.font = SLATE_FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const measured = this.typed.length === 0 ? 0 : ctx.measureText(this.typed).width;
    const width = measured > SLATE_TEXT_MAX_PX ? SLATE_TEXT_MAX_PX : measured;
    const start = (w - width - SLATE_CARET_WIDTH_PX) / 2;
    if (this.typed.length > 0) {
      ctx.fillStyle = PALETTE[SLATE_STYLE.text];
      ctx.fillText(this.typed, start, h / 2, SLATE_TEXT_MAX_PX);
    }
    ctx.fillStyle = PALETTE[SLATE_STYLE.caret];
    ctx.fillRect(start + width + 2, (h - SLATE_CARET_HEIGHT_PX) / 2, SLATE_CARET_WIDTH_PX, SLATE_CARET_HEIGHT_PX);
    this.slateTexture.needsUpdate = true;
  }

  dispose(): void {
    this.body.geometry.dispose();
    this.keypad.geometry.dispose();
    this.keypad.material.dispose();
    this.slate.geometry.dispose();
    this.slate.material.dispose();
    this.keypadTexture.dispose();
    this.slateTexture.dispose();
  }
}
