// Pure: the timeline of a zone change (design 4, "Zone complete"; requirements 12.5 to 12.7).
// Per frame, in place, real time only (the sim scale is 0 on the `zoneTransition` screen).
// No DOM, no three.js.
//
//   banner  "Zone complete" shows            BANNER_SECONDS
//   fadeOut the screen goes black            FADE_OUT_SECONDS
//   hold    black until the next zone is ready (0 s when it already is)
//   -- Swap: `Game` swaps the world, teleports, resets the candle, enters the next zone --
//   fadeIn  the screen comes back            FADE_IN_SECONDS
//   -- Done: `Game` presents the next question --
//
// The fades take 1 s together and the whole timeline 1.8 s, so even with the banner it stays under the
// 2 seconds of requirement 12.5. Only a hold on black (a zone that is still building) makes it longer.

/** Seconds the "Zone complete" banner shows before the fade starts. */
export const BANNER_SECONDS = 0.8;
/** Seconds to fade to black. */
export const FADE_OUT_SECONDS = 0.5;
/** Seconds to fade back in. */
export const FADE_IN_SECONDS = 0.5;
/** Most the banner and both fades may take together, with the next zone ready (requirement 12.5). */
export const MAX_TRANSITION_SECONDS = 2;

export type TransitionPhase = 'idle' | 'banner' | 'fadeOut' | 'hold' | 'fadeIn';

export interface ZoneTransition {
  phase: TransitionPhase;
  /** Seconds left in a timed phase (`banner`, `fadeOut`, `fadeIn`). Not used in `idle` and `hold`. */
  left: number;
}

/** Bit flags `step` returns. A step may set several: a long frame can cross more than one boundary. */
export const TransitionStep = {
  None: 0,
  /** `phase` changed: the view shows the new phase. */
  PhaseChanged: 1,
  /** The screen is black and the next zone is ready: swap the world now. Once per transition. */
  Swap: 2,
  /** The timeline is over: the next question shows. Once per transition. */
  Done: 4,
} as const;

export function createZoneTransition(): ZoneTransition {
  return { phase: 'idle', left: 0 };
}

/** True while a transition runs. */
export function isRunning(t: ZoneTransition): boolean {
  return t.phase !== 'idle';
}

/** Starts the timeline at the banner. */
export function begin(t: ZoneTransition): void {
  t.phase = 'banner';
  t.left = BANNER_SECONDS;
}

/** Stops the timeline at once (a new run). */
export function reset(t: ZoneTransition): void {
  t.phase = 'idle';
  t.left = 0;
}

/**
 * Moves the timeline on by `realDt` seconds and returns `TransitionStep` flags. `nextReady` says whether
 * the next zone can be swapped in: it is built, or it has no world and the swap is skipped. Black holds
 * until `nextReady` is true. Allocation free.
 */
export function step(t: ZoneTransition, realDt: number, nextReady: boolean): number {
  if (t.phase === 'idle') return TransitionStep.None;
  let flags = 0;
  let dt = realDt > 0 ? realDt : 0;
  // A frame can cross a boundary, and the rest of it goes to the next phase. At most 4 passes.
  for (let pass = 0; pass < 4; pass++) {
    switch (t.phase) {
      case 'banner':
        t.left -= dt;
        if (t.left > 0) return flags;
        dt = -t.left;
        t.phase = 'fadeOut';
        t.left = FADE_OUT_SECONDS;
        flags |= TransitionStep.PhaseChanged;
        break;
      case 'fadeOut':
        t.left -= dt;
        if (t.left > 0) return flags;
        dt = -t.left;
        flags |= TransitionStep.PhaseChanged;
        if (!nextReady) {
          // Fully black and the zone is not ready: wait, with no timer.
          t.phase = 'hold';
          t.left = 0;
          return flags;
        }
        flags |= TransitionStep.Swap;
        t.phase = 'fadeIn';
        t.left = FADE_IN_SECONDS;
        break;
      case 'hold':
        if (!nextReady) return flags;
        // The fade in starts from the moment the zone is ready, not from the frame's leftover.
        dt = 0;
        flags |= TransitionStep.PhaseChanged | TransitionStep.Swap;
        t.phase = 'fadeIn';
        t.left = FADE_IN_SECONDS;
        break;
      case 'fadeIn':
        t.left -= dt;
        if (t.left > 0) return flags;
        t.phase = 'idle';
        t.left = 0;
        return flags | TransitionStep.PhaseChanged | TransitionStep.Done;
    }
  }
  return flags;
}
