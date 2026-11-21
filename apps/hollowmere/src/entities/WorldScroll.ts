// The world parchment (design 5.10, requirement 6.5): a floating parchment plane above the street
// that shows the current prompt, with a "REMATCH" tag on a comeback (requirement 7.7).
//
// One mesh and one material, so one draw call per scene pass. The 1024 x 512 canvas and its texture
// are made once; `show` redraws the canvas only when the prompt or the tag changes. The prompt is
// written with `fillText`, so pack text never runs as markup (requirement 3.6). `update` turns the
// plane to the camera around the Y axis and allocates nothing.
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type Object3D } from 'three';
import { PALETTE } from '../render/palette';
import {
  SCROLL_BORDER_PX,
  SCROLL_CANVAS_HEIGHT_PX,
  SCROLL_CANVAS_WIDTH_PX,
  SCROLL_FONT_MAX_PX,
  SCROLL_HEIGHT_METERS,
  SCROLL_ROLLS,
  SCROLL_SHEET,
  SCROLL_STYLE,
  SCROLL_TAG,
  SCROLL_TAG_FONT_PX,
  SCROLL_TAG_TEXT,
  SCROLL_WIDTH_METERS,
  fitScrollText,
  scrollFont,
  type MeasureScrollText,
  type ScrollTextLayout,
} from '../rules/worldScroll';

/** The canvas calls the parchment uses. A browser `CanvasRenderingContext2D` fits. */
export type ScrollContext2D = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineJoin'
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

/** A canvas the parchment can draw on: an `HTMLCanvasElement`, or a stand in for tests. */
export interface ScrollCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): ScrollContext2D | null;
}

/**
 * Waits until the parchment font is loaded, so the first prompt is measured and drawn with it.
 * Never rejects: without the font the fallback faces draw the prompt.
 */
export async function loadScrollFont(): Promise<void> {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts) return;
  try {
    await fonts.load(scrollFont(SCROLL_FONT_MAX_PX));
  } catch {
    // The fallback fonts draw the prompt.
  }
}

function createCanvas(): ScrollCanvas {
  return document.createElement('canvas');
}

export class WorldScroll {
  /** Add this to the world scene. Hidden until a question is shown. */
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly texture: CanvasTexture;
  /** Width in pixels of text in the parchment font, for `fitScrollText`. */
  readonly measure: MeasureScrollText;

  private readonly context: ScrollContext2D;
  private shownPrompt: string | null = null;
  private shownRematch = false;
  private textLayout: ScrollTextLayout | null = null;

  /**
   * @param camera The player camera (no parent, so its position is world space). The plane turns to it.
   * @param canvas Tests pass a stand in.
   */
  constructor(
    private readonly camera: Object3D,
    canvas: ScrollCanvas = createCanvas(),
  ) {
    canvas.width = SCROLL_CANVAS_WIDTH_PX;
    canvas.height = SCROLL_CANVAS_HEIGHT_PX;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The world parchment needs a 2D canvas.');
    this.context = context;
    this.measure = (text, sizePx) => {
      context.font = scrollFont(sizePx);
      return context.measureText(text).width;
    };
    // The canvas element is a valid texture image; the stand in for tests is never uploaded.
    this.texture = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
    this.texture.name = 'world-parchment';
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;

    // Unlit and unfogged, so the prompt reads at night from across the street.
    const material = new MeshBasicMaterial({ name: 'world-parchment', map: this.texture, fog: false });
    this.mesh = new Mesh(new PlaneGeometry(SCROLL_WIDTH_METERS, SCROLL_HEIGHT_METERS), material);
    this.mesh.name = 'world-parchment';
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.visible = false;
  }

  /** The prompt on the parchment, or null while it is hidden. */
  get prompt(): string | null {
    return this.mesh.visible ? this.shownPrompt : null;
  }

  /** True while the "REMATCH" tag shows. */
  get rematch(): boolean {
    return this.mesh.visible && this.shownRematch;
  }

  /** The layout of the prompt last drawn, or null before the first one. */
  get layout(): ScrollTextLayout | null {
    return this.textLayout;
  }

  /** Puts the parchment's center at the zone's scroll anchor. */
  placeAt(x: number, y: number, z: number): void {
    this.mesh.position.set(x, y, z);
    this.update();
  }

  /**
   * Shows `prompt` (requirement 6.5) with the "REMATCH" tag when `rematch` is true (requirement 7.7).
   * Redraws the canvas only when one of them changed since the last draw.
   */
  show(prompt: string, rematch: boolean): void {
    if (prompt !== this.shownPrompt || rematch !== this.shownRematch) {
      this.shownPrompt = prompt;
      this.shownRematch = rematch;
      this.draw(prompt, rematch);
    }
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  /** Turns the plane to the camera around the Y axis. Allocation free. */
  update(): void {
    const cam = this.camera.position;
    const p = this.mesh.position;
    this.mesh.rotation.set(0, Math.atan2(cam.x - p.x, cam.z - p.z), 0);
  }

  private draw(prompt: string, rematch: boolean): void {
    const ctx = this.context;
    const border = SCROLL_BORDER_PX;
    ctx.clearRect(0, 0, SCROLL_CANVAS_WIDTH_PX, SCROLL_CANVAS_HEIGHT_PX);

    // Bone parchment edge to edge, with rolled ends in mist and ink lines.
    const sheet = SCROLL_SHEET;
    ctx.fillStyle = PALETTE[SCROLL_STYLE.sheet];
    ctx.fillRect(sheet.x, sheet.y, sheet.width, sheet.height);
    ctx.lineWidth = border;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PALETTE[SCROLL_STYLE.border];
    for (const roll of SCROLL_ROLLS) {
      ctx.fillStyle = PALETTE[SCROLL_STYLE.roll];
      ctx.fillRect(roll.x, roll.y, roll.width, roll.height);
      ctx.strokeRect(roll.x + border / 2, roll.y + border / 2, roll.width - border, roll.height - border);
      // A second ink line along the roll, so it reads as a curl.
      const mid = roll.x + roll.width / 2;
      ctx.beginPath();
      ctx.moveTo(mid, roll.y + border);
      ctx.lineTo(mid, roll.y + roll.height - border);
      ctx.stroke();
    }
    ctx.lineJoin = 'miter';
    ctx.strokeRect(sheet.x + border / 2, sheet.y + border / 2, sheet.width - border, sheet.height - border);

    // The prompt, as plain text. `maxWidth` squeezes a line that is too wide even at the smallest size.
    const layout = fitScrollText(prompt, this.measure);
    this.textLayout = layout;
    ctx.font = scrollFont(layout.fontPx);
    ctx.fillStyle = PALETTE[SCROLL_STYLE.text];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < layout.lines.length; i++) {
      ctx.fillText(layout.lines[i]!, layout.centerX, layout.baselines[i]!, layout.maxWidthPx);
    }

    if (rematch) {
      const tag = SCROLL_TAG;
      ctx.fillStyle = PALETTE[SCROLL_STYLE.tag];
      ctx.fillRect(tag.x, tag.y, tag.width, tag.height);
      ctx.lineJoin = 'miter';
      ctx.strokeStyle = PALETTE[SCROLL_STYLE.border];
      ctx.strokeRect(tag.x + border / 2, tag.y + border / 2, tag.width - border, tag.height - border);
      ctx.font = scrollFont(SCROLL_TAG_FONT_PX);
      ctx.fillStyle = PALETTE[SCROLL_STYLE.tagText];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(SCROLL_TAG_TEXT, tag.x + tag.width / 2, tag.y + tag.height / 2, tag.width - 2 * border - 16);
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
