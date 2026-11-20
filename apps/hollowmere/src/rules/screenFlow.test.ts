import { describe, expect, it } from 'vitest';
import { INITIAL_SCREEN, reduce, VICTORY_SECONDS, type ScreenEvent, type ScreenName, type ScreenState } from './screenFlow';

function run(start: ScreenState, ...events: ScreenEvent[]): ScreenState {
  return events.reduce(reduce, start);
}

function at(name: ScreenName, extra: Partial<ScreenState> = {}): ScreenState {
  return { ...INITIAL_SCREEN, name, ...extra };
}

describe('screenFlow happy paths', () => {
  it('has a victory time of 4 seconds and starts in loading', () => {
    expect(VICTORY_SECONDS).toBe(4);
    expect(INITIAL_SCREEN.name).toBe('loading');
  });

  it('loading goes to title when the pack is ready and to error when loading fails', () => {
    expect(reduce(INITIAL_SCREEN, { type: 'packReady' }).name).toBe('title');
    expect(reduce(INITIAL_SCREEN, { type: 'loadFailed' }).name).toBe('error');
  });

  it('error goes back to loading on retry', () => {
    expect(reduce(at('error'), { type: 'retry' }).name).toBe('loading');
  });

  it('title goes to onboarding or straight to playing on play', () => {
    expect(reduce(at('title'), { type: 'play', onboarding: true }).name).toBe('onboarding');
    expect(reduce(at('title'), { type: 'play', onboarding: false }).name).toBe('playing');
    expect(reduce(at('onboarding'), { type: 'onboardingDone' }).name).toBe('playing');
  });

  it('settings opened from the title returns to the title', () => {
    const s = run(at('title'), { type: 'openSettings' });
    expect(s.name).toBe('settings');
    expect(s.returnTo).toBe('title');
    expect(reduce(s, { type: 'closeSettings' }).name).toBe('title');
  });

  it('settings opened from the pause menu returns to the pause menu and keeps resumeTo', () => {
    const s = run(at('explanation'), { type: 'pause' }, { type: 'openSettings' });
    expect(s.name).toBe('settings');
    expect(s.returnTo).toBe('paused');
    const back = reduce(s, { type: 'closeSettings' });
    expect(back.name).toBe('paused');
    expect(back.resumeTo).toBe('explanation');
  });

  it('a wrong answer shows the card and dismissing it returns to playing', () => {
    expect(run(at('playing'), { type: 'wrongAnswer' }).name).toBe('explanation');
    expect(run(at('playing'), { type: 'wrongAnswer' }, { type: 'dismissCard' }).name).toBe('playing');
  });

  it('pausing during play resumes to playing', () => {
    const paused = reduce(at('playing'), { type: 'pause' });
    expect(paused.name).toBe('paused');
    expect(paused.resumeTo).toBe('playing');
    expect(reduce(paused, { type: 'resume' }).name).toBe('playing');
  });

  it('pausing during a card resumes to the card', () => {
    const paused = run(at('playing'), { type: 'wrongAnswer' }, { type: 'pause' });
    expect(paused.name).toBe('paused');
    expect(paused.resumeTo).toBe('explanation');
    expect(reduce(paused, { type: 'resume' }).name).toBe('explanation');
  });

  it('restart level asks first, cancel returns to the pause menu and confirm starts playing', () => {
    const asking = run(at('playing'), { type: 'pause' }, { type: 'restartLevel' });
    expect(asking.name).toBe('confirmRestart');
    expect(reduce(asking, { type: 'cancelRestart' }).name).toBe('paused');
    expect(reduce(asking, { type: 'confirmRestart' })).toMatchObject({ name: 'playing', resumeTo: 'playing' });
  });

  it('confirming a restart from a paused card does not bring the card back later', () => {
    const s = run(at('explanation'), { type: 'pause' }, { type: 'restartLevel' }, { type: 'confirmRestart' }, { type: 'pause' });
    expect(s).toMatchObject({ name: 'paused', resumeTo: 'playing' });
  });

  it('quit to title leaves the pause menu', () => {
    expect(run(at('playing'), { type: 'pause' }, { type: 'quitToTitle' }).name).toBe('title');
  });

  it('a completed zone shows the transition and then plays on', () => {
    expect(run(at('playing'), { type: 'zoneComplete' }).name).toBe('zoneTransition');
    expect(run(at('playing'), { type: 'zoneComplete' }, { type: 'transitionDone' }).name).toBe('playing');
  });

  it('defeating the boss shows victory, then results, then play again starts a run', () => {
    expect(run(at('playing'), { type: 'bossDefeated' }).name).toBe('victory');
    expect(run(at('playing'), { type: 'bossDefeated' }, { type: 'victoryDone' }).name).toBe('results');
    expect(run(at('results'), { type: 'playAgain' }).name).toBe('playing');
  });

  it('returns the same object for a pair the diagram does not have', () => {
    const s = at('title');
    expect(reduce(s, { type: 'wrongAnswer' })).toBe(s);
    expect(reduce(at('playing'), { type: 'resume' }).name).toBe('playing');
    const results = at('results');
    expect(reduce(results, { type: 'pause' })).toBe(results);
  });
});
