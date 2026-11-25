// Small DOM helpers for the Studio views. Text is always set with `textContent`, so lesson text and
// teacher input never run as markup.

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

/** What every Studio view gives back. */
export interface View {
  readonly root: HTMLElement;
  dispose(): void;
}

let nextId = 0;

/** A unique id for linking a label, hint or heading to the element it describes. */
export function uid(prefix: string): string {
  nextId += 1;
  return `${prefix}-${nextId}`;
}
