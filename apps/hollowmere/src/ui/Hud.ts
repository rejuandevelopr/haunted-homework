import { PALETTE_TOKENS, paletteHex } from '../render/palette';
import './hud.css';
import { renderHudMarkup } from './hudMarkup';
import { type HudState, MOCK_HUD_STATE } from './hudModel';

/** CSS variable name for a palette token, for example `--hlk-night-navy`. */
export function paletteCssVar(token: string): string {
  return `--hlk-${token}`;
}

/** A palette token as a CSS hex color, for example `#f28c28`. */
function cssHex(token: Parameters<typeof paletteHex>[0]): string {
  return `#${paletteHex(token).toString(16).padStart(6, '0')}`;
}

/**
 * The HUD: plain HTML and CSS layered over the canvas. Everything lives under one
 * root element, so screenshot mode can hide the whole HUD with `setVisible(false)`.
 * The look test shows a static mockup; `render` redraws it from a new state.
 */
export class Hud {
  readonly root: HTMLElement;

  constructor(parent: HTMLElement = document.body, state: HudState = MOCK_HUD_STATE) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'Heads up display');
    // Palette tokens become CSS variables, so the stylesheet never writes a color.
    for (const token of PALETTE_TOKENS) {
      this.root.style.setProperty(paletteCssVar(token), cssHex(token));
    }
    this.render(state);
    parent.appendChild(this.root);
  }

  /** Redraws the HUD from a state. Not for the render loop: it rebuilds the markup. */
  render(state: HudState): void {
    this.root.innerHTML = renderHudMarkup(state);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  dispose(): void {
    this.root.remove();
  }
}
