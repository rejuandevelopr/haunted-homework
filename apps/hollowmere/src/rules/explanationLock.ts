// Pure: the dismiss lock of the explanation card (design 3.8). Per frame, in place, real time only.
// `step` gets the real frame delta, never the scaled one, so the sim time scale cannot change the lock (requirement 8.9).

/** Real seconds the card ignores keys and clicks (requirement 8.5). */
export const DISMISS_LOCK_SECONDS = 1.5;

export interface CardLock {
  shown: boolean;
  /** Real seconds since the card appeared. */
  elapsed: number;
}

export function createCardLock(): CardLock {
  return { shown: false, elapsed: 0 };
}

/** The card appears: the lock starts from 0. */
export function show(l: CardLock): void {
  l.shown = true;
  l.elapsed = 0;
}

/** Adds real time while the card is shown. */
export function step(l: CardLock, realDt: number): void {
  if (l.shown && realDt > 0) l.elapsed += realDt;
}

/** True once the card is shown and the lock is over. The "Press any key to continue" prompt follows this. */
export function canDismiss(l: CardLock): boolean {
  return l.shown && l.elapsed >= DISMISS_LOCK_SECONDS;
}

/** Hides the card and returns true when allowed. Otherwise returns false and changes nothing. */
export function tryDismiss(l: CardLock): boolean {
  if (!canDismiss(l)) return false;
  l.shown = false;
  l.elapsed = 0;
  return true;
}
