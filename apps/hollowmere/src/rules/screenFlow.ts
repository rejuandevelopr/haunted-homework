// Pure: the screen state machine (design "Screen state machine", 3.13). Event time, immutable.
// No DOM, no three.js. `Game` sends events and reacts to the new state.

/** Seconds the victory screen shows before the results appear. */
export const VICTORY_SECONDS = 4;

export type ScreenName =
  | 'loading'
  | 'error'
  | 'title'
  | 'settings'
  | 'onboarding'
  | 'playing'
  | 'explanation'
  | 'paused'
  | 'confirmRestart'
  | 'zoneTransition'
  | 'victory'
  | 'results';

export interface ScreenState {
  readonly name: ScreenName;
  /** Where `resume` goes from `paused`. Set when the pause starts, so a card is never dropped. */
  readonly resumeTo: 'playing' | 'explanation';
  /** Where `closeSettings` goes from `settings`. */
  readonly returnTo: 'title' | 'paused';
}

export type ScreenEvent =
  | { readonly type: 'packReady' }
  | { readonly type: 'loadFailed' }
  | { readonly type: 'retry' }
  | { readonly type: 'play'; readonly onboarding: boolean }
  | { readonly type: 'onboardingDone' }
  | { readonly type: 'wrongAnswer' }
  | { readonly type: 'dismissCard' }
  | { readonly type: 'pause' }
  | { readonly type: 'resume' }
  | { readonly type: 'openSettings' }
  | { readonly type: 'closeSettings' }
  | { readonly type: 'restartLevel' }
  | { readonly type: 'cancelRestart' }
  | { readonly type: 'confirmRestart' }
  | { readonly type: 'quitToTitle' }
  | { readonly type: 'zoneComplete' }
  | { readonly type: 'transitionDone' }
  | { readonly type: 'bossDefeated' }
  | { readonly type: 'victoryDone' }
  | { readonly type: 'playAgain' };

/** The first screen of a page load. */
export const INITIAL_SCREEN: ScreenState = { name: 'loading', resumeTo: 'playing', returnTo: 'title' };

function go(s: ScreenState, name: ScreenName): ScreenState {
  return { ...s, name };
}

/** Starts or resumes play with a clean `resumeTo`. */
function toPlaying(s: ScreenState): ScreenState {
  return { ...s, name: 'playing', resumeTo: 'playing' };
}

/**
 * The next screen state. A pair that the state diagram does not have returns the same state object.
 */
export function reduce(s: ScreenState, e: ScreenEvent): ScreenState {
  switch (s.name) {
    case 'loading':
      if (e.type === 'packReady') return go(s, 'title');
      if (e.type === 'loadFailed') return go(s, 'error');
      return s;
    case 'error':
      return e.type === 'retry' ? go(s, 'loading') : s;
    case 'title':
      if (e.type === 'openSettings') return { ...s, name: 'settings', returnTo: 'title' };
      if (e.type === 'play') return e.onboarding ? go(s, 'onboarding') : toPlaying(s);
      return s;
    case 'settings':
      return e.type === 'closeSettings' ? go(s, s.returnTo) : s;
    case 'onboarding':
      return e.type === 'onboardingDone' ? toPlaying(s) : s;
    case 'playing':
      if (e.type === 'wrongAnswer') return go(s, 'explanation');
      if (e.type === 'pause') return { ...s, name: 'paused', resumeTo: 'playing' };
      if (e.type === 'zoneComplete') return go(s, 'zoneTransition');
      if (e.type === 'bossDefeated') return go(s, 'victory');
      return s;
    case 'explanation':
      if (e.type === 'dismissCard') return go(s, 'playing');
      if (e.type === 'pause') return { ...s, name: 'paused', resumeTo: 'explanation' };
      return s;
    case 'paused':
      if (e.type === 'resume') return go(s, s.resumeTo);
      if (e.type === 'openSettings') return { ...s, name: 'settings', returnTo: 'paused' };
      if (e.type === 'restartLevel') return go(s, 'confirmRestart');
      if (e.type === 'quitToTitle') return { ...s, name: 'title', resumeTo: 'playing' };
      return s;
    case 'confirmRestart':
      if (e.type === 'cancelRestart') return go(s, 'paused');
      if (e.type === 'confirmRestart') return toPlaying(s);
      return s;
    case 'zoneTransition':
      return e.type === 'transitionDone' ? go(s, 'playing') : s;
    case 'victory':
      return e.type === 'victoryDone' ? go(s, 'results') : s;
    case 'results':
      return e.type === 'playAgain' ? toPlaying(s) : s;
  }
}
