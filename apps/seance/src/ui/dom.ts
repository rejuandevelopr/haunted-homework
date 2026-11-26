// Small DOM helpers. Text is always set with `textContent`, so lesson text never runs as markup.

/**
 * @param tag Element name.
 * @param className Optional class names.
 * @param text Optional text content.
 */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** `true` when the player asked their system for less motion. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Says something through the `aria-live="polite"` region in `index.html`. */
export function announce(text: string): void {
  const live = document.getElementById('live');
  if (!live) return;
  live.textContent = '';
  window.setTimeout(() => {
    live.textContent = text;
  }, 30);
}

/**
 * Types `text` into `target` letter by letter. With reduced motion the whole text appears at once.
 * Hide `target` from screen readers (`aria-hidden`) and `announce` the text instead.
 *
 * @returns A function that stops the typing.
 */
export function typeInto(target: HTMLElement, text: string): () => void {
  if (reducedMotion() || text.length === 0) {
    target.textContent = text;
    return () => undefined;
  }
  target.textContent = '';
  let shown = 0;
  const timer = window.setInterval(() => {
    shown += 1;
    target.textContent = text.slice(0, shown);
    if (shown >= text.length) window.clearInterval(timer);
  }, 22);
  return () => window.clearInterval(timer);
}

/** A big button in the house style. */
export function button(label: string, onClick: () => void, extraClass = ''): HTMLButtonElement {
  const b = el('button', `sn-button ${extraClass}`.trim(), label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
