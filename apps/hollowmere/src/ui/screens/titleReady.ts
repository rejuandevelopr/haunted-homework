/** The performance mark the perf script waits for to sum the first load size (requirement 19.3). */
export const TITLE_READY_MARK = 'hlk-title-ready';

let marked = false;

/**
 * Sets `performance.mark('hlk-title-ready')` once, when the title buttons are shown, enabled and focusable.
 * Later calls (Quit to title, a second title screen) do nothing. It runs in production builds too: the
 * mark is not debug code. It runs when a screen opens, never per frame.
 */
export function markTitleReady(): void {
  if (marked || typeof performance === 'undefined') return;
  marked = true;
  performance.mark(TITLE_READY_MARK);
}
