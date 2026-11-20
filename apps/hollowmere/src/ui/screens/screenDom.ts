import { PALETTE_TOKENS, paletteHex } from '../../render/palette';
import './screens.css';

/** A palette token as a CSS hex color, for example `#f28c28`. */
function cssHex(token: Parameters<typeof paletteHex>[0]): string {
  return `#${paletteHex(token).toString(16).padStart(6, '0')}`;
}

/**
 * Full screen root for a menu screen. Palette tokens become `--hlk-<token>` variables
 * on it, so screens.css never writes a color of its own.
 */
export function createScreenRoot(...classNames: string[]): HTMLDivElement {
  const root = document.createElement('div');
  root.classList.add('hlk-screen', ...classNames);
  for (const token of PALETTE_TOKENS) {
    root.style.setProperty(`--hlk-${token}`, cssHex(token));
  }
  return root;
}

/** The brand line in Creepster above a panel. Text is set with `textContent`. The title screen asks for an `h1`. */
export function createBrand(tag: 'p' | 'h1' = 'p'): HTMLElement {
  const brand = document.createElement(tag);
  brand.className = 'hlk-brand';
  brand.textContent = 'HAUNTED HOMEWORK';
  return brand;
}

/**
 * A parchment panel with a title. The panel is labelled by its title, so a screen reader announces it when it opens.
 * @param titleId A unique id for the title element.
 */
export function createPanel(titleId: string, titleText: string): { panel: HTMLElement; title: HTMLElement } {
  const panel = document.createElement('section');
  panel.className = 'hlk-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', titleId);
  const title = document.createElement('h2');
  title.id = titleId;
  title.className = 'hlk-panel-title';
  title.textContent = titleText;
  panel.append(title);
  return { panel, title };
}

/** Moves the keyboard focus to the first control (button or slider) of a screen that just opened (requirement 4.8). */
export function focusFirst(root: HTMLElement): void {
  root.querySelector<HTMLElement>('button, input')?.focus();
}

/** A real `<button>` styled as a wooden plank. The label is set with `textContent`. */
export function createPlankButton(label: string, onClick: () => void, primary = true): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = primary ? 'hlk-plank hlk-plank-primary' : 'hlk-plank';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}
