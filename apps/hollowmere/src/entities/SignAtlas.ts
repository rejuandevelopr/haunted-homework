// The shared Answer_Wisp sign atlas (design 5.2): one 2048 x 1024 canvas and one CanvasTexture,
// made once at start up. `drawSign` redraws one 512 x 256 slot when a question is presented, so no
// texture is ever created after start up (requirement 6.6). Option text is written with `fillText`
// only: pack text is never parsed as markup. Slot positions, styles and placement come from the pure
// rules in `rules/signAtlas.ts` and `rules/signLayout.ts`.
import { FONTS, type AnswerMarker } from '@hlk/kit';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { PALETTE } from '../render/palette';
import {
  SIGN_ATLAS_HEIGHT_PX,
  SIGN_ATLAS_WIDTH_PX,
  SIGN_SLOTS,
  markerCircleRadius,
  markerPolygon,
  signPlacement,
  signSlotRect,
  signStyle,
  type PixelRect,
  type SignPlacement,
  type SignStyle,
} from '../rules/signAtlas';
import { SIGN_FONT_PX, fitSign, type MeasureText, type SignLayout } from '../rules/signLayout';

/** The canvas calls the atlas uses. A browser `CanvasRenderingContext2D` fits. */
export type SignContext2D = Pick<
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
  | 'closePath'
  | 'arc'
  | 'fill'
  | 'stroke'
  | 'fillText'
  | 'measureText'
>;

/** A canvas the atlas can draw on: an `HTMLCanvasElement`, or a stand in for tests. */
export interface SignCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): SignContext2D | null;
}

/** The CSS font of sign text at `sizePx`: the typewriter face ("Special Elite") and its fallbacks. */
export function signFont(sizePx: number): string {
  return String(sizePx) + 'px ' + FONTS.typewriter;
}

/**
 * Waits until the sign font is loaded, so the first signs are measured and drawn with it. Never
 * rejects: without the font (offline, blocked) the signs use the fallback faces.
 */
export async function loadSignFont(): Promise<void> {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts) return;
  try {
    await fonts.load(signFont(SIGN_FONT_PX));
  } catch {
    // The fallback fonts draw the signs.
  }
}

function createCanvas(): SignCanvas {
  return document.createElement('canvas');
}

export class SignAtlas {
  readonly texture: CanvasTexture;
  private readonly context: SignContext2D;

  /** Width in pixels of `text` at `sizePx` in the sign font, for `fitSign`. */
  readonly measure: MeasureText;

  /**
   * @param canvas A 2D canvas; tests pass a stand in.
   * @param slots How many 512 x 256 slots this atlas uses: `SIGN_SLOTS` (8, the default) or up to
   * `SIGN_ATLAS_SLOTS` (16) for a user with more labels, such as the match spirits.
   */
  constructor(
    canvas: SignCanvas = createCanvas(),
    readonly slots: number = SIGN_SLOTS,
  ) {
    canvas.width = SIGN_ATLAS_WIDTH_PX;
    canvas.height = SIGN_ATLAS_HEIGHT_PX;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The sign atlas needs a 2D canvas.');
    this.context = context;
    this.measure = (text, sizePx) => {
      context.font = signFont(sizePx);
      return context.measureText(text).width;
    };
    // The canvas element is a valid texture image; the stand in for tests is never uploaded.
    this.texture = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
    this.texture.name = 'wisp-sign-atlas';
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  /**
   * Draws one sign into `slot` (0 to 7): a bone background with an ink border (6 px, or 14 px in high
   * contrast), the shape marker at the left, and the option text in up to two lines. Returns the layout,
   * whose `widthPx` and `heightPx` are the part of the slot the sign uses. Call `commit` after the last
   * sign of a question. Runs when a question is presented, never per frame.
   */
  drawSign(slot: number, text: string, marker: AnswerMarker, highContrast: boolean): SignLayout {
    const rect = signSlotRect(slot, this.slots);
    const layout = fitSign(text, this.measure);
    const style = signStyle(highContrast);
    const place = signPlacement(layout);
    const ctx = this.context;
    const x = rect.x;
    const y = rect.y;
    this.drawFrame(rect, layout, style);

    // The shape marker, so color is never the only cue (requirement 6.2).
    const cx = x + place.markerCx;
    const cy = y + place.markerCy;
    const points = markerPolygon(marker, cx, cy, layout.markerPx);
    ctx.beginPath();
    if (points.length === 0) {
      ctx.arc(cx, cy, markerCircleRadius(layout.markerPx), 0, Math.PI * 2);
    } else {
      ctx.moveTo(points[0]!, points[1]!);
      for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
      ctx.closePath();
    }
    ctx.fillStyle = PALETTE[style.markerFill];
    ctx.fill();
    ctx.lineWidth = style.markerOutlinePx;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PALETTE[style.markerOutline];
    ctx.stroke();

    this.drawText(rect, layout, place, style);
    return layout;
  }

  /**
   * Draws one numbered tag into `slot` (0 to 7): the same parchment sign as `drawSign`, but the left badge
   * is a pumpkin disc holding `label` (for example the candle number "3") instead of a shape marker, so the
   * number and the item text read together (requirement 9.3). Both are written with `fillText` only.
   * Returns the layout, whose `widthPx` and `heightPx` are the part of the slot the tag uses.
   */
  drawNumberedSign(slot: number, label: string, text: string, highContrast: boolean): SignLayout {
    const rect = signSlotRect(slot, this.slots);
    const layout = fitSign(text, this.measure);
    const style = signStyle(highContrast);
    const place = signPlacement(layout);
    const ctx = this.context;
    this.drawFrame(rect, layout, style);

    const cx = rect.x + place.markerCx;
    const cy = rect.y + place.markerCy;
    ctx.beginPath();
    ctx.arc(cx, cy, markerCircleRadius(layout.markerPx), 0, Math.PI * 2);
    ctx.fillStyle = PALETTE[style.markerFill];
    ctx.fill();
    ctx.lineWidth = style.markerOutlinePx;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PALETTE[style.markerOutline];
    ctx.stroke();

    // The number, centered in the disc. One digit fits at 0.8 of the marker size.
    ctx.font = signFont(Math.round(layout.markerPx * 0.8));
    ctx.fillStyle = PALETTE[style.text];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy, layout.markerPx * 0.8);

    this.drawText(rect, layout, place, style);
    return layout;
  }

  /** Clears the slot, then fills the used part with the sign background and its border. */
  private drawFrame(rect: PixelRect, layout: SignLayout, style: SignStyle): void {
    const ctx = this.context;
    const w = layout.widthPx;
    const h = layout.heightPx;
    ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
    ctx.fillStyle = PALETTE[style.background];
    ctx.fillRect(rect.x, rect.y, w, h);
    const border = style.borderPx;
    ctx.lineWidth = border;
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = PALETTE[style.border];
    ctx.strokeRect(rect.x + border / 2, rect.y + border / 2, w - border, h - border);
  }

  /** The sign text, as plain text. `maxWidth` squeezes a line that is too wide even at the smallest font. */
  private drawText(rect: PixelRect, layout: SignLayout, place: SignPlacement, style: SignStyle): void {
    const ctx = this.context;
    ctx.font = signFont(layout.fontPx);
    ctx.fillStyle = PALETTE[style.text];
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < layout.lines.length; i++) {
      ctx.fillText(layout.lines[i]!, rect.x + place.textX, rect.y + place.baselines[i]!, layout.textMaxWidthPx);
    }
  }

  /** Empties one slot. */
  clearSlot(slot: number): void {
    const rect = signSlotRect(slot, this.slots);
    this.context.clearRect(rect.x, rect.y, rect.width, rect.height);
  }

  /** Uploads the redrawn atlas with the next render. */
  commit(): void {
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
