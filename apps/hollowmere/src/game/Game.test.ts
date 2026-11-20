import { validatePack, type QuestionPack } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcaseJson from '../content/showcase-fractions.json';
import { DEFAULT_SETTINGS } from '../rules/settings';
import { Game, MAX_FRAME_SECONDS, type GameContext } from './Game';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const pack: QuestionPack = validated.pack;

function makeGame(overrides: Partial<GameContext> = {}): { game: Game; calls: string[]; worldDts: number[]; playerDts: number[] } {
  const calls: string[] = [];
  const worldDts: number[] = [];
  const playerDts: number[] = [];
  const game = new Game({
    pack,
    player: {
      update: (dt) => {
        calls.push('player');
        playerDts.push(dt);
      },
    },
    renderer: {
      render: () => {
        calls.push('render');
      },
    },
    world: {
      update: (simDt) => {
        calls.push('world');
        worldDts.push(simDt);
      },
    },
    settings: DEFAULT_SETTINGS,
    dev: { freeCamera: false, endFrame: () => calls.push('dev') },
    ...overrides,
  });
  return { game, calls, worldDts, playerDts };
}

function escape(game: Game): void {
  game.router.keyDown({
    code: 'Escape',
    key: 'Escape',
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    preventDefault: () => undefined,
  });
}

describe('Game start run flow', () => {
  it('starts in loading, then plays Zone 1 with a fresh session', () => {
    const { game } = makeGame();
    expect(game.screen).toBe('loading');
    expect(game.host.started).toBe(false);
    game.start(11);
    expect(game.screen).toBe('playing');
    expect(game.host.state.current?.question.type).toBe('multipleChoice');
    expect(game.host.state.difficulty.level).toBe(1);
    expect(game.progress).toEqual({ zoneIndex: 0, correctInZone: 0, quotaAnswers: 0, levelComplete: false });
  });

  it('startRun again replaces the session with the new seed', () => {
    const { game } = makeGame();
    game.start(1);
    const first = game.host.state.rngState;
    game.startRun(2);
    expect(game.host.state.rngState).not.toBe(first);
    expect(game.host.state.log).toHaveLength(0);
  });
});

describe('Game frame', () => {
  it('runs the player, the world, the renderer and the dev tools in that order', () => {
    const { game, calls } = makeGame();
    game.start(1);
    game.frame(0.016);
    expect(calls).toEqual(['player', 'world', 'render', 'dev']);
  });

  it('clamps a long frame', () => {
    const { game, worldDts } = makeGame();
    game.start(1);
    game.frame(5);
    expect(worldDts).toEqual([MAX_FRAME_SECONDS]);
  });

  it('leaves the player alone when the dev camera is free', () => {
    const { game, calls } = makeGame({ dev: { freeCamera: true, endFrame: () => undefined } });
    game.start(1);
    game.frame(0.016);
    expect(calls).toEqual(['world', 'render']);
  });

  it('stops the simulation while paused but keeps rendering, and resumes with Escape or the pointer lock', () => {
    const { game, calls, worldDts, playerDts } = makeGame();
    game.start(1);
    escape(game);
    expect(game.screen).toBe('paused');
    calls.length = 0;
    game.frame(0.016);
    expect(calls).toEqual(['world', 'render', 'dev']);
    expect(worldDts).toEqual([0]);
    expect(playerDts).toEqual([]);

    escape(game);
    expect(game.screen).toBe('playing');
    game.frame(0.016);
    expect(playerDts).toHaveLength(1);

    game.router.blur();
    expect(game.screen).toBe('paused');
    game.onLockChange(true);
    expect(game.screen).toBe('playing');
  });

  it('pauses when the pointer lock is lost in play', () => {
    const { game } = makeGame();
    game.start(1);
    game.onLockChange(true);
    escape(game);
    expect(game.screen).toBe('playing');
    game.onLockChange(false);
    expect(game.screen).toBe('paused');
  });
});
