import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { INITIAL_SCREEN, reduce, type ScreenEvent, type ScreenName, type ScreenState } from './screenFlow';

/** Every arrow of the design state diagram, written out as "from>to". */
const DIAGRAM_EDGES: ReadonlySet<string> = new Set([
  'loading>title',
  'loading>error',
  'error>loading',
  'title>settings',
  'settings>title',
  'settings>paused',
  'title>onboarding',
  'title>playing',
  'onboarding>playing',
  'playing>explanation',
  'explanation>playing',
  'playing>paused',
  'explanation>paused',
  'paused>playing',
  'paused>explanation',
  'paused>settings',
  'paused>confirmRestart',
  'confirmRestart>paused',
  'confirmRestart>playing',
  'paused>title',
  'playing>zoneTransition',
  'zoneTransition>playing',
  'playing>victory',
  'victory>results',
  'results>playing',
]);

const SCREENS: ReadonlySet<ScreenName> = new Set([
  'loading',
  'error',
  'title',
  'settings',
  'onboarding',
  'playing',
  'explanation',
  'paused',
  'confirmRestart',
  'zoneTransition',
  'victory',
  'results',
]);

const arbEvent: fc.Arbitrary<ScreenEvent> = fc.oneof(
  fc.constantFrom<ScreenEvent>(
    { type: 'packReady' },
    { type: 'loadFailed' },
    { type: 'retry' },
    { type: 'onboardingDone' },
    { type: 'wrongAnswer' },
    { type: 'dismissCard' },
    { type: 'pause' },
    { type: 'resume' },
    { type: 'openSettings' },
    { type: 'closeSettings' },
    { type: 'restartLevel' },
    { type: 'cancelRestart' },
    { type: 'confirmRestart' },
    { type: 'quitToTitle' },
    { type: 'zoneComplete' },
    { type: 'transitionDone' },
    { type: 'bossDefeated' },
    { type: 'victoryDone' },
    { type: 'playAgain' },
  ),
  fc.boolean().map((onboarding): ScreenEvent => ({ type: 'play', onboarding })),
);

describe('screen flow properties', () => {
  // Feature: hollowmere-gameplay, Property 31: Pausing never loses the card or the screen
  // **Validates: Requirements 4.4, 4.5, 8.7**
  it('only reaches states of the state diagram, over any event sequence', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 80 }), (events) => {
        let s = INITIAL_SCREEN;
        for (const e of events) {
          const next = reduce(s, e);
          expect(SCREENS.has(next.name)).toBe(true);
          if (next !== s) expect(DIAGRAM_EDGES.has(`${s.name}>${next.name}`), `${s.name} -${e.type}-> ${next.name}`).toBe(true);
          s = next;
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 31: Pausing never loses the card or the screen
  // **Validates: Requirements 4.4, 4.5, 8.7**
  it('pause then resume returns to the same screen, and restartLevel then cancelRestart returns to paused', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 60 }), (events) => {
        let s: ScreenState = INITIAL_SCREEN;
        for (const e of events) {
          s = reduce(s, e);
          if (s.name === 'playing' || s.name === 'explanation') {
            const paused = reduce(s, { type: 'pause' });
            expect(paused.name).toBe('paused');
            expect(reduce(paused, { type: 'resume' }).name).toBe(s.name);
          }
          if (s.name === 'paused') {
            const asking = reduce(s, { type: 'restartLevel' });
            expect(asking.name).toBe('confirmRestart');
            const back = reduce(asking, { type: 'cancelRestart' });
            expect(back.name).toBe('paused');
            expect(back.resumeTo).toBe(s.resumeTo);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 31: Pausing never loses the card or the screen
  // **Validates: Requirements 4.4, 4.5, 8.7**
  it('menu detours while paused never lose the screen that was paused', () => {
    const menuEvent = fc.constantFrom<ScreenEvent>(
      { type: 'openSettings' },
      { type: 'closeSettings' },
      { type: 'restartLevel' },
      { type: 'cancelRestart' },
    );
    fc.assert(
      fc.property(fc.constantFrom<'playing' | 'explanation'>('playing', 'explanation'), fc.array(menuEvent, { maxLength: 20 }), (screen, detour) => {
        const start: ScreenState = { ...INITIAL_SCREEN, name: screen };
        let s = reduce(start, { type: 'pause' });
        for (const e of detour) s = reduce(s, e);
        // Back out of whatever menu is open, then resume.
        for (const e of [{ type: 'closeSettings' }, { type: 'cancelRestart' }, { type: 'resume' }] as const) s = reduce(s, e);
        expect(s.name).toBe(screen);
      }),
      { numRuns: 150 },
    );
  });
});
