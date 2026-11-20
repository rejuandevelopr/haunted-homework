// Pure: how fast the game simulation runs on each screen (design "Time scale by screen"). No DOM, no three.js.
// The card, its lock, the blaster cooldown and the candle dim use real time and ignore this scale.
import type { ScreenName } from './screenFlow';

/** Sim speed while the explanation card is shown (requirement 8.4). */
export const EXPLANATION_SCALE = 0.2;

export interface TimeScaleMode {
  readonly relaxed: boolean;
  readonly midnight: boolean;
}

/**
 * Simulation scale for a screen.
 * - `playing`, `victory`, `onboarding`: 1 (onboarding is playable; victory keeps VFX and the dawn blend running).
 * - `explanation`: 0.2, or 1 in relaxed and midnight mode.
 * - `paused`, `confirmRestart`, `settings`, `zoneTransition`: 0. The zone fade uses real time.
 * - `title`, `results`, `loading`, `error`: 0. The title fly through camera and the results backdrop do not run the sim.
 */
export function simScale(screen: ScreenName, mode: TimeScaleMode): number {
  switch (screen) {
    case 'playing':
    case 'victory':
    case 'onboarding':
      return 1;
    case 'explanation':
      return mode.relaxed || mode.midnight ? 1 : EXPLANATION_SCALE;
    case 'paused':
    case 'confirmRestart':
    case 'settings':
    case 'zoneTransition':
    case 'title':
    case 'results':
    case 'loading':
    case 'error':
      return 0;
  }
}
