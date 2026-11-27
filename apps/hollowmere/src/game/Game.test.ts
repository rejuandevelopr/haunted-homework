import {
  MAX_WAX,
  NARRATOR_LINES,
  validatePack,
  type AnswerResponse,
  type LearningReport,
  type QuestionPack,
  type QuestionType,
  type SessionState,
} from '@hlk/kit';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import type { CryptOpening } from '../entities/CryptDoors';
import { DIM_SECONDS, RELIGHT_WAX, SEED_WAX } from '../rules/candle';
import { VICTORY_SECONDS } from '../rules/screenFlow';
import { createCrypt, exitOpen, routeQuestion } from '../rules/crypt';
import { TargetKind } from '../rules/hitscan';
import { DEFAULT_SETTINGS, type Settings } from '../rules/settings';
import type { SoundCue } from '../rules/soundCues';
import { ZONES, type ZoneId } from '../rules/zones';
import type { TransitionPhase } from '../rules/zoneTransition';
import type { CardContent } from '../ui/answerText';
import { ZONE_GOALS, ZONE_HINTS } from '../ui/hudModel';
import {
  Game,
  MAX_FRAME_SECONDS,
  TITLE_ZONE,
  type GameContext,
  VICTORY_BURSTS,
  VICTORY_RAIN_BURSTS,
  type GameBoss,
  type GameCryptDoors,
  type GameHud,
  type GameLamps,
  type GamePresenter,
  type GameSkeletons,
  type GameTimeOfDay,
  type GameTransitionView,
  type GameVictoryView,
  type GameZones,
} from './Game';
import type { PresentAnchor } from './QuestionPresenter';
import { CRYPT_PRESENT_ANCHORS, presentAnchorFor } from './zoneAnchors';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const pack: QuestionPack = validated.pack;

/** What the fake HUD was last told, per setter, and how many setter calls it got. */
interface HudRecord {
  orders: unknown[] | null;
  question: unknown[] | null;
  wax: number | null;
  streak: number | null;
  score: number | null;
  boss: number | null | undefined;
  crosshair: boolean | null;
  subtitle: string | null | undefined;
  raised: boolean | null;
  radio: boolean | null;
  dim: boolean | null;
  hitMarker: boolean | null;
  waxFlash: boolean | null;
  abilitiesHidden: boolean | null;
  calls: number;
}

function fakeHud(): { hud: GameHud; seen: HudRecord } {
  const seen: HudRecord = {
    orders: null,
    question: null,
    wax: null,
    streak: null,
    score: null,
    boss: undefined,
    crosshair: null,
    subtitle: undefined,
    raised: null,
    radio: null,
    dim: null,
    hitMarker: null,
    waxFlash: null,
    abilitiesHidden: null,
    calls: 0,
  };
  const hud: GameHud = {
    setOrders: (title, goal, done, quota, hints) => {
      seen.calls += 1;
      seen.orders = hints === undefined ? [title, goal, done, quota] : [title, goal, done, quota, hints];
    },
    setQuestion: (prompt, rematch) => {
      seen.calls += 1;
      seen.question = [prompt, rematch];
    },
    setWax: (wax) => {
      seen.calls += 1;
      seen.wax = wax;
    },
    setStreak: (streak) => {
      seen.calls += 1;
      seen.streak = streak;
    },
    setScore: (score) => {
      seen.calls += 1;
      seen.score = score;
    },
    setBoss: (segments) => {
      seen.calls += 1;
      seen.boss = segments;
    },
    setCrosshair: (visible) => {
      seen.calls += 1;
      seen.crosshair = visible;
    },
    setSubtitle: (text) => {
      seen.calls += 1;
      seen.subtitle = text;
    },
    setSubtitleRaised: (raised) => {
      seen.calls += 1;
      seen.raised = raised;
    },
    setRadio: (speaking) => {
      seen.calls += 1;
      seen.radio = speaking;
    },
    setDim: (on) => {
      seen.calls += 1;
      seen.dim = on;
    },
    setHitMarker: (visible) => {
      seen.calls += 1;
      seen.hitMarker = visible;
    },
    setWaxFlash: (on) => {
      seen.calls += 1;
      seen.waxFlash = on;
    },
    setAbilitiesHidden: (hidden) => {
      seen.calls += 1;
      seen.abilitiesHidden = hidden;
    },
  };
  return { hud, seen };
}

/** What the fake blaster and aim saw. */
interface WeaponRecord {
  recoils: number;
  visible: boolean | null;
  updates: number[];
  turn: [number, number] | null;
  /** The target index the fake aim returns for a shot, and for each digit key. */
  hit: number;
  nth: Record<number, number>;
  aimed: number;
}

/** A presenter fake: the four wisp era members from `base`, and puzzle members that do nothing unless `extra` says so. */
function fakePresenter(
  base: Pick<GamePresenter, 'begin' | 'present' | 'clear' | 'onHit'>,
  extra: Partial<GamePresenter> = {},
): GamePresenter {
  return {
    onKey: () => null,
    resetPuzzle: () => undefined,
    typing: false,
    update: () => undefined,
    writeTargets: () => undefined,
    answerPoint: () => false,
    ...base,
    ...extra,
  };
}

interface Harness {
  game: Game;
  hud: HudRecord;
  weapon: WeaponRecord;
  calls: string[];
  worldDts: number[];
  playerDts: number[];
  titleTimes: number[];
  seeds: number[];
  locks: { requested: number; released: number; result: boolean; supported: boolean };
  placed: { count: number };
  saved: Settings[];
}

function makeGame(overrides: Partial<GameContext> = {}): Harness {
  const calls: string[] = [];
  const worldDts: number[] = [];
  const playerDts: number[] = [];
  const titleTimes: number[] = [];
  const saved: Settings[] = [];
  const locks = { requested: 0, released: 0, result: true, supported: true };
  const placed = { count: 0 };
  const seeds: number[] = [];
  let seedCounter = 100;
  const { hud, seen } = fakeHud();
  const weapon: WeaponRecord = { recoils: 0, visible: null, updates: [], turn: null, hit: -1, nth: {}, aimed: 0 };
  const game = new Game({
    pack,
    hud,
    player: {
      update: (dt) => {
        calls.push('player');
        playerDts.push(dt);
      },
      setTurnInput: (yaw, pitch) => {
        weapon.turn = [yaw, pitch];
      },
    },
    weapon: {
      setVisible: (visible) => {
        weapon.visible = visible;
      },
      recoil: () => {
        weapon.recoils += 1;
      },
      update: (dt) => {
        weapon.updates.push(dt);
      },
    },
    aim: {
      firstHit: () => {
        weapon.aimed += 1;
        return weapon.hit;
      },
      nthFromLeft: (_targets, n) => weapon.nth[n] ?? -1,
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
    titleCamera: { update: (seconds) => titleTimes.push(seconds) },
    platform: {
      lockSupported: () => locks.supported,
      requestLock: () => {
        locks.requested += 1;
        return Promise.resolve(locks.result);
      },
      releaseLock: () => {
        locks.released += 1;
      },
      applySettings: (s) => saved.push(s),
      placeAtStart: () => {
        placed.count += 1;
      },
    },
    newSeed: () => {
      seedCounter += 1;
      seeds.push(seedCounter);
      return seedCounter;
    },
    settings: DEFAULT_SETTINGS,
    dev: { freeCamera: false, endFrame: () => calls.push('dev') },
    ...overrides,
  });
  return { game, hud: seen, weapon, calls, worldDts, playerDts, titleTimes, seeds, locks, placed, saved };
}

/** A game that is in Zone 1 with the title behind it. */
function makePlaying(overrides: Partial<GameContext> = {}): Harness {
  const harness = makeGame(overrides);
  harness.game.start();
  harness.game.play();
  harness.calls.length = 0;
  return harness;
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
  it('starts in loading, shows the title, then Play starts Zone 1 with a fresh session and asks for the pointer lock', () => {
    const { game, locks, placed } = makeGame();
    expect(game.screen).toBe('loading');
    expect(game.host.started).toBe(false);
    game.start();
    expect(game.screen).toBe('title');
    expect(game.host.started).toBe(false);
    game.play();
    expect(game.screen).toBe('playing');
    expect(locks.requested).toBe(1);
    expect(placed.count).toBe(1);
    expect(game.host.state.current?.question.type).toBe('multipleChoice');
    expect(game.host.state.difficulty.level).toBe(1);
    expect(game.progress).toEqual({ zoneIndex: 0, correctInZone: 0, quotaAnswers: 0, levelComplete: false });
  });

  it('Play does nothing outside the title screen', () => {
    const { game, seeds } = makePlaying();
    game.play();
    expect(seeds).toHaveLength(1);
  });

  it('the dev start zone starts the first run in that zone with the earlier quotas counted, and later runs in the default', () => {
    const times: (number | undefined)[] = [];
    const platform = {
      lockSupported: () => true,
      requestLock: () => Promise.resolve(true),
      releaseLock: () => undefined,
      applySettings: () => undefined,
      placeAtStart: (timeOfDay?: number) => {
        times.push(timeOfDay);
      },
    };
    const { game } = makeGame({ platform, dev: { freeCamera: false, endFrame: () => undefined, startZone: 1 } });
    game.start();
    game.play();
    expect(game.progress).toEqual({ zoneIndex: 1, correctInZone: 0, quotaAnswers: ZONES[0].quota, levelComplete: false });
    expect(times).toEqual([ZONES[1].startTimeOfDay]);
    game.startRun(5);
    expect(game.progress.zoneIndex).toBe(0);
    expect(times).toEqual([ZONES[1].startTimeOfDay, undefined]);
  });

  it('startRun again replaces the session with the new seed', () => {
    const { game } = makePlaying();
    const first = game.host.state.rngState;
    game.startRun(2);
    expect(game.host.state.rngState).not.toBe(first);
    expect(game.host.state.log).toHaveLength(0);
  });
});

describe('Game frame', () => {
  it('runs the player, the world, the renderer and the dev tools in that order', () => {
    const { game, calls } = makePlaying();
    game.frame(0.016);
    expect(calls).toEqual(['player', 'world', 'render', 'dev']);
  });

  it('drifts the wisps on simulation time and lets them write their targets after the set is cleared, and a new run hides them', () => {
    const seen = { updates: [] as number[], countAtWrite: [] as number[], hides: 0 };
    const { game } = makePlaying({
      wisps: {
        update: (dt) => seen.updates.push(dt),
        writeTargets: (targets) => {
          seen.countAtWrite.push(targets.count);
          targets.count += 2;
        },
        hide: () => {
          seen.hides += 1;
        },
        resolveCorrect: () => false,
        resolveWrong: () => false,
      },
    });
    expect(seen.hides).toBe(1);
    game.frame(0.016);
    game.frame(0.016);
    expect(seen.updates).toEqual([0.016, 0.016]);
    expect(seen.countAtWrite).toEqual([0, 0]);
    expect(game.targets.count).toBe(2);
    escape(game);
    game.frame(0.016);
    expect(seen.updates[2]).toBe(0);
    game.startRun(9);
    expect(seen.hides).toBe(2);
  });

  it('presents the first question of every run with the zone anchor, and clears it on the way to the title', () => {
    const seen = { begins: [] as number[], presented: [] as unknown[], anchors: [] as unknown[], clears: 0 };
    const presenter = fakePresenter({
      begin: (seed) => seen.begins.push(seed),
      present: (current, anchor) => {
        seen.presented.push(current);
        seen.anchors.push(anchor);
      },
      clear: () => {
        seen.clears += 1;
      },
      onHit: () => null,
    });
    const { game, hud, seeds } = makePlaying({ presenter });
    expect(seen.begins).toEqual(seeds);
    expect(seen.presented).toEqual([game.host.state.current]);
    expect(seen.anchors).toEqual([presentAnchorFor(0)]);
    // The presenter owns the prompt: the frame's HUD sync leaves it alone.
    game.host.answer(rightOption(game), ZONES[0].types);
    game.frame(0.016);
    expect(hud.question).toBeNull();

    escape(game);
    game.quitToTitle();
    expect(seen.clears).toBe(1);
    game.play();
    expect(seen.begins).toEqual(seeds);
    expect(seen.presented).toHaveLength(2);
  });

  it('clamps a long frame', () => {
    const { game, worldDts } = makePlaying();
    game.frame(5);
    expect(worldDts).toEqual([MAX_FRAME_SECONDS]);
  });

  it('leaves the player alone when the dev camera is free', () => {
    const { game, calls } = makePlaying({ dev: { freeCamera: true, endFrame: () => undefined } });
    game.frame(0.016);
    expect(calls).toEqual(['world', 'render']);
  });

  it('stops the simulation while paused but keeps rendering, and resumes with Escape or the pointer lock', () => {
    const { game, calls, worldDts, playerDts } = makePlaying();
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
    const { game } = makePlaying();
    game.onLockChange(true);
    escape(game);
    expect(game.screen).toBe('playing');
    game.onLockChange(false);
    expect(game.screen).toBe('paused');
  });

  it('pauses on a hidden tab', () => {
    const { game } = makePlaying();
    game.router.hidden();
    expect(game.screen).toBe('paused');
  });

  it('flies the title camera while the title or settings from the title shows, and never in play', () => {
    const { game, titleTimes, calls } = makeGame();
    game.start();
    game.frame(0.05);
    game.frame(0.05);
    expect(titleTimes).toHaveLength(2);
    expect(titleTimes[1]).toBeCloseTo(0.1, 9);
    expect(calls).not.toContain('player');

    game.openSettings();
    game.frame(0.05);
    expect(titleTimes).toHaveLength(3);
    game.closeSettings();
    game.play();
    game.frame(0.05);
    expect(titleTimes).toHaveLength(3);
  });

  it('does not fly the title camera when the dev camera is free', () => {
    const { game, titleTimes } = makeGame({ dev: { freeCamera: true, endFrame: () => undefined } });
    game.start();
    game.frame(0.05);
    expect(titleTimes).toEqual([]);
  });
});

/** The right option of the current multiple choice question (Zone 1 asks only those). */
function rightOption(game: Game): number {
  const question = game.host.state.current?.question;
  if (question?.type !== 'multipleChoice') throw new Error('expected a multiple choice question');
  return question.correctIndex;
}

describe('Game HUD', () => {
  it('writes nothing before the first run', () => {
    const { game, hud } = makeGame();
    game.start();
    game.frame(0.016);
    expect(hud.calls).toBe(0);
  });

  it('shows the new run at once: Zone 1 orders, the session question, a full candle, streak and score 0', () => {
    const { game, hud } = makePlaying();
    const zone = ZONES[0];
    // Zone 1 shows the control hints from the first frame (requirement 13.5).
    expect(hud.orders).toEqual([zone.name, ZONE_GOALS[zone.id], 0, zone.quota, ZONE_HINTS.graveyardGate]);
    expect(hud.question).toEqual([game.host.state.current?.question.prompt, false]);
    expect(hud.wax).toBe(MAX_WAX);
    expect(hud.streak).toBe(0);
    expect(hud.score).toBe(0);
    expect(hud.boss).toBeNull();
    expect(hud.crosshair).toBe(true);
    expect(hud.subtitle).toBeNull();
  });

  it('follows the session on the next frame after an answer, with the rematch tag on a comeback', () => {
    const { game, hud } = makePlaying();
    // A wrong answer comes back after two more answers (the kit comeback gap).
    const wrong = (rightOption(game) + 1) % 2;
    game.host.answer(wrong, ZONES[0].types);
    game.host.answer(rightOption(game), ZONES[0].types);
    game.host.answer(rightOption(game), ZONES[0].types);
    game.frame(0.016);
    const state = game.host.state;
    expect(state.current?.comeback).toBe(true);
    expect(hud.question).toEqual([state.current?.question.prompt, true]);
    expect(hud.streak).toBe(state.streak);
    expect(hud.streak).toBe(2);
    expect(hud.score).toBe(state.score);
    expect(hud.score).toBeGreaterThan(0);
  });

  it('hides the crosshair while paused and shows it again in play', () => {
    const { game, hud } = makePlaying();
    escape(game);
    game.frame(0.016);
    expect(hud.crosshair).toBe(false);
    escape(game);
    game.frame(0.016);
    expect(hud.crosshair).toBe(true);
  });

  it('a restart puts the HUD back to the start of the run', () => {
    const { game, hud } = makePlaying();
    game.host.answer(rightOption(game), ZONES[0].types);
    game.frame(0.016);
    expect(hud.streak).toBe(1);
    escape(game);
    game.requestRestart();
    game.confirmRestart();
    expect(hud.streak).toBe(0);
    expect(hud.score).toBe(0);
    expect(hud.wax).toBe(MAX_WAX);
    expect(hud.question).toEqual([game.host.state.current?.question.prompt, false]);
  });
});

describe('Game menus', () => {
  it('releases the pointer lock when the pause menu opens', () => {
    const { game, locks } = makePlaying();
    const before = locks.released;
    escape(game);
    expect(locks.released).toBe(before + 1);
  });

  it('tells the screen listener about every change', () => {
    const { game } = makeGame();
    const seen: string[] = [];
    game.onScreenChange = (state, previous) => seen.push(`${previous.name}>${state.name}`);
    game.start();
    game.play();
    escape(game);
    game.requestRestart();
    game.cancelRestart();
    game.openSettings();
    game.closeSettings();
    game.quitToTitle();
    expect(seen).toEqual([
      'loading>title',
      'title>playing',
      'playing>paused',
      'paused>confirmRestart',
      'confirmRestart>paused',
      'paused>settings',
      'settings>paused',
      'paused>title',
    ]);
  });

  it('Resume asks for the pointer lock and resumes when the lock arrives', async () => {
    const { game, locks } = makePlaying();
    escape(game);
    const requested = locks.requested;
    const locked = await game.resume();
    expect(locked).toBe(true);
    expect(locks.requested).toBe(requested + 1);
    game.onLockChange(true);
    expect(game.screen).toBe('playing');
  });

  it('Resume stays on the pause menu when the lock is refused', async () => {
    const { game, locks } = makePlaying();
    escape(game);
    locks.result = false;
    expect(await game.resume()).toBe(false);
    expect(game.screen).toBe('paused');
  });

  it('Resume continues at once when the browser has no pointer lock', async () => {
    const { game, locks } = makePlaying();
    escape(game);
    locks.supported = false;
    expect(await game.resume()).toBe(true);
    expect(game.screen).toBe('playing');
  });

  it('Play with a refused lock still plays with the keyboard', () => {
    const { game, locks } = makeGame();
    locks.result = false;
    game.start();
    game.play();
    expect(game.screen).toBe('playing');
    game.frame(0.016);
    expect(game.screen).toBe('playing');
  });

  it('asks for confirmation, then restarts with a new seed, Zone 1 and a full candle', () => {
    const { game, seeds, placed, locks } = makePlaying();
    escape(game);
    game.requestRestart();
    expect(game.screen).toBe('confirmRestart');
    const stateBefore = game.host.state;
    expect(seeds).toHaveLength(1);

    game.confirmRestart();
    expect(game.screen).toBe('playing');
    expect(seeds).toHaveLength(2);
    expect(seeds[1]).not.toBe(seeds[0]);
    expect(game.host.state).not.toBe(stateBefore);
    expect(game.host.state.log).toHaveLength(0);
    expect(game.progress).toEqual({ zoneIndex: 0, correctInZone: 0, quotaAnswers: 0, levelComplete: false });
    expect(placed.count).toBe(2);
    expect(locks.requested).toBe(2);
  });

  it('Keep playing returns to the pause menu without a new session', () => {
    const { game, seeds } = makePlaying();
    escape(game);
    game.requestRestart();
    const stateBefore = game.host.state;
    game.cancelRestart();
    expect(game.screen).toBe('paused');
    expect(game.host.state).toBe(stateBefore);
    expect(seeds).toHaveLength(1);
  });

  it('confirmRestart does nothing outside the confirmation', () => {
    const { game, seeds } = makePlaying();
    game.confirmRestart();
    expect(seeds).toHaveLength(1);
  });

  it('Quit to title shows the title again, and Play starts a new run', () => {
    const { game, seeds } = makePlaying();
    escape(game);
    game.quitToTitle();
    expect(game.screen).toBe('title');
    game.play();
    expect(game.screen).toBe('playing');
    expect(seeds).toHaveLength(2);
  });

  it('Settings from the pause menu returns to the pause menu, and from the title to the title', () => {
    const { game } = makePlaying();
    escape(game);
    game.openSettings();
    expect(game.screen).toBe('settings');
    game.closeSettings();
    expect(game.screen).toBe('paused');
    game.quitToTitle();
    game.openSettings();
    game.closeSettings();
    expect(game.screen).toBe('title');
  });

  it('a settings change reaches the platform and the time scale', () => {
    const { game, saved, worldDts } = makePlaying();
    const relaxed: Settings = { ...DEFAULT_SETTINGS, sensitivity: 2, highContrast: true };
    game.changeSettings(relaxed);
    expect(saved).toEqual([relaxed]);
    expect(game.currentSettings).toBe(relaxed);
    game.frame(0.016);
    expect(worldDts).toEqual([0.016]);
  });
});

function key(game: Game, code: string, keyName = code, repeat = false): void {
  game.router.keyDown({
    code,
    key: keyName,
    repeat,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    preventDefault: () => undefined,
  });
}

function click(game: Game): void {
  game.router.mouseDown({ button: 0, preventDefault: () => undefined });
}

describe('Game Lantern Blaster', () => {
  it('a click fires one hitscan shot with the recoil, and the next one waits for the 0.3 s cooldown', () => {
    const { game, weapon } = makePlaying();
    weapon.hit = 3;
    click(game);
    expect(game.shots).toBe(1);
    expect(game.lastShotTarget).toBe(3);
    expect(weapon.recoils).toBe(1);
    expect(weapon.aimed).toBe(1);

    // Too soon: no shot, no recoil, no aim.
    game.frame(0.1);
    click(game);
    expect(game.shots).toBe(1);
    expect(weapon.aimed).toBe(1);

    game.frame(0.1);
    game.frame(0.1);
    weapon.hit = -1;
    key(game, 'Space', ' ');
    expect(game.shots).toBe(2);
    expect(game.lastShotTarget).toBe(-1);
    expect(weapon.recoils).toBe(2);
  });

  it('a held Space never auto fires, and nothing fires outside play', () => {
    const { game, weapon } = makePlaying();
    key(game, 'Space', ' ', true);
    expect(game.shots).toBe(0);
    escape(game);
    click(game);
    key(game, 'Space', ' ');
    expect(game.shots).toBe(0);
    expect(weapon.recoils).toBe(0);
  });

  it('digit N fires at the Nth answer target from the left, and does nothing without one', () => {
    const { game, weapon } = makePlaying();
    key(game, 'Digit2', '2');
    expect(game.shots).toBe(0);
    weapon.nth[2] = 5;
    key(game, 'Digit2', '2');
    expect(game.shots).toBe(1);
    expect(game.lastShotTarget).toBe(5);
    expect(weapon.recoils).toBe(1);
    expect(weapon.aimed).toBe(0);
  });

  it('a digit pressed during the cooldown is queued and fires when the cooldown ends, not before', () => {
    const { game, weapon } = makePlaying();
    weapon.nth[2] = 5;
    weapon.nth[3] = 6;
    key(game, 'Digit2', '2');
    expect(game.shots).toBe(1);
    // Inside the cooldown: nothing fires yet.
    game.frame(0.1);
    key(game, 'Digit3', '3');
    expect(game.shots).toBe(1);
    game.frame(0.1);
    expect(game.shots).toBe(1);
    // The cooldown ends in this frame: the queued press fires at once, at the target it picks now.
    game.frame(0.1);
    expect(game.shots).toBe(2);
    expect(game.lastShotTarget).toBe(6);
    expect(weapon.recoils).toBe(2);
    // One press, one shot.
    for (let i = 0; i < 3; i++) game.frame(0.1);
    expect(game.shots).toBe(2);
  });

  it('queued digits fire one per cooldown, in the order they were pressed', () => {
    const { game, weapon } = makePlaying();
    weapon.nth[1] = 4;
    weapon.nth[2] = 5;
    weapon.nth[3] = 6;
    key(game, 'Digit1', '1');
    key(game, 'Digit2', '2');
    key(game, 'Digit3', '3');
    expect(game.shots).toBe(1);
    for (let i = 0; i < 3; i++) game.frame(0.1);
    expect(game.shots).toBe(2);
    expect(game.lastShotTarget).toBe(5);
    for (let i = 0; i < 3; i++) game.frame(0.1);
    expect(game.shots).toBe(3);
    expect(game.lastShotTarget).toBe(6);
  });

  it('a queued digit with no target at fire time is dropped and does not use the cooldown', () => {
    const { game, weapon } = makePlaying();
    weapon.nth[1] = 4;
    weapon.nth[2] = 5;
    key(game, 'Digit1', '1');
    key(game, 'Digit8', '8');
    key(game, 'Digit2', '2');
    for (let i = 0; i < 3; i++) game.frame(0.1);
    // Digit 8 finds no target, so digit 2 fires in the same frame.
    expect(game.shots).toBe(2);
    expect(game.lastShotTarget).toBe(5);
  });

  it('queued digits are dropped when play stops, so nothing fires after a pause', async () => {
    const { game, weapon } = makePlaying();
    weapon.nth[1] = 4;
    weapon.nth[2] = 5;
    key(game, 'Digit1', '1');
    key(game, 'Digit2', '2');
    escape(game);
    for (let i = 0; i < 5; i++) game.frame(0.1);
    expect(game.shots).toBe(1);
    await game.resume();
    for (let i = 0; i < 5; i++) game.frame(0.1);
    expect(game.shots).toBe(1);
  });

  it('applies the held arrow keys to the player every frame', () => {
    const { game, weapon } = makePlaying();
    key(game, 'ArrowLeft');
    key(game, 'ArrowUp');
    game.frame(0.016);
    expect(weapon.turn).toEqual([1, 1]);
    game.router.keyUp({ code: 'ArrowLeft' });
    key(game, 'ArrowRight');
    game.router.keyUp({ code: 'ArrowUp' });
    game.frame(0.016);
    expect(weapon.turn).toEqual([-1, 0]);
  });

  it('shows the blaster in play and on the pause menu, hides it on the title, and updates it in real time', () => {
    const { game, weapon } = makeGame();
    game.start();
    game.frame(0.016);
    expect(weapon.visible).toBe(false);
    game.play();
    game.frame(0.016);
    expect(weapon.visible).toBe(true);
    escape(game);
    game.frame(0.02);
    expect(weapon.visible).toBe(true);
    // Paused: the world stops, the blaster still gets real time (its recoil finishes).
    expect(weapon.updates.at(-1)).toBe(0.02);
    game.quitToTitle();
    game.frame(0.016);
    expect(weapon.visible).toBe(false);
  });

  it('the target set is empty until views write spheres, and a new run clears the shot record', () => {
    const { game, weapon } = makePlaying();
    game.frame(0.016);
    expect(game.targets.count).toBe(0);
    weapon.hit = 0;
    click(game);
    expect(game.shots).toBe(1);
    game.startRun(9);
    expect(game.shots).toBe(0);
    expect(game.lastShotTarget).toBe(-1);
  });
});

/** A game with fakes for the wisps, the presenter, the VFX pool and the card, to follow an answer end to end. */
function makeAnswering(overrides: Partial<GameContext> = {}) {
  const seen = {
    resolved: [] as string[],
    bursts: [] as number[][],
    puffs: [] as number[][],
    presented: 0,
    card: [] as string[],
    cardContent: null as CardContent | null,
    cardReady: false,
    cardHides: 0,
  };
  const harness = makePlaying({
    wisps: {
      update: () => undefined,
      // Four wisps, one target each, with the option index as the reference.
      writeTargets: (targets) => {
        for (let i = 0; i < 4; i++) {
          targets.kind[i] = TargetKind.Wisp;
          targets.ref[i] = i;
        }
        targets.count = 4;
      },
      hide: () => undefined,
      resolveCorrect: (option, out) => {
        seen.resolved.push('correct:' + String(option));
        out.x = 1;
        out.y = 2;
        out.z = 3;
        return true;
      },
      resolveWrong: (option, out) => {
        seen.resolved.push('wrong:' + String(option));
        out.x = 4;
        out.y = 5;
        out.z = 6;
        return true;
      },
    },
    presenter: fakePresenter({
      begin: () => undefined,
      present: () => {
        seen.presented += 1;
      },
      clear: () => undefined,
      onHit: (kind, ref) => (kind === TargetKind.Wisp ? ref : null),
    }),
    vfx: {
      burstCorrect: (x, y, z) => seen.bursts.push([x, y, z]),
      puffWrong: (x, y, z) => seen.puffs.push([x, y, z]),
      update: () => undefined,
      clear: () => undefined,
    },
    card: {
      show: (content) => {
        seen.card.push('show');
        seen.cardContent = content;
      },
      setReady: (ready) => {
        seen.cardReady = ready;
      },
      hide: () => {
        seen.cardHides += 1;
      },
    },
    ...overrides,
  });
  // One frame lets the wisps write their targets.
  harness.game.frame(0.016);
  return { ...harness, seen };
}

function wrongOption(game: Game): number {
  return (rightOption(game) + 1) % 2;
}

describe('Game answers', () => {
  it('a correct shot bursts the wisp, counts for the zone and the session, and shows the next question after 0.6 s', () => {
    const { game, weapon, seen, hud } = makeAnswering();
    const right = rightOption(game);
    weapon.hit = right;
    click(game);

    expect(seen.resolved).toEqual(['correct:' + String(right)]);
    expect(seen.bursts).toEqual([[1, 2, 3]]);
    expect(game.progress.correctInZone).toBe(1);
    expect(game.progress.quotaAnswers).toBe(1);
    expect(game.host.state.streak).toBe(1);
    expect(game.screen).toBe('playing');
    game.frame(0.016);
    expect(hud.streak).toBe(1);
    expect(hud.score).toBeGreaterThan(0);
    expect(hud.orders?.[2]).toBe(1);

    // The burst plays; the next question waits for 0.6 s of simulation time.
    const before = seen.presented;
    for (let i = 0; i < 5; i++) game.frame(0.1);
    expect(seen.presented).toBe(before);
    game.frame(0.1);
    game.frame(0.1);
    expect(seen.presented).toBe(before + 1);
  });

  it('the burst does not run while paused', () => {
    const { game, weapon, seen } = makeAnswering();
    weapon.hit = rightOption(game);
    click(game);
    const before = seen.presented;
    escape(game);
    for (let i = 0; i < 20; i++) game.frame(0.1);
    expect(seen.presented).toBe(before);
    escape(game);
    for (let i = 0; i < 8; i++) game.frame(0.1);
    expect(seen.presented).toBe(before + 1);
  });

  it('a wrong shot splits the wisp and shows the card at once, with the lesson, and the world slows to 20 percent', () => {
    const { game, weapon, seen, worldDts } = makeAnswering();
    const question = game.host.state.current?.question;
    if (question?.type !== 'multipleChoice') throw new Error('expected a multiple choice question');
    weapon.hit = wrongOption(game);
    click(game);

    expect(seen.resolved).toEqual(['wrong:' + String(wrongOption(game))]);
    expect(seen.puffs).toEqual([[4, 5, 6]]);
    expect(game.screen).toBe('explanation');
    expect(seen.card).toEqual(['show']);
    expect(seen.cardContent?.rightAnswer).toBe('Right answer: ' + question.options[question.correctIndex]);
    expect(seen.cardContent?.feedback.length).toBeGreaterThan(0);
    expect(game.progress.correctInZone).toBe(0);
    expect(game.host.state.streak).toBe(0);

    game.frame(0.1);
    expect(worldDts.at(-1)).toBeCloseTo(0.02, 9);
  });

  it('runs the world at normal speed under the card in relaxed mode', () => {
    const { game, weapon, worldDts } = makeAnswering({ settings: { ...DEFAULT_SETTINGS, relaxed: true } });
    weapon.hit = wrongOption(game);
    click(game);
    expect(game.screen).toBe('explanation');
    game.frame(0.1);
    expect(worldDts.at(-1)).toBeCloseTo(0.1, 9);
  });

  it('ignores keys and clicks for 1.5 real seconds, then shows the prompt, and a press closes the card without a shot', () => {
    const { game, weapon, seen } = makeAnswering();
    weapon.hit = wrongOption(game);
    click(game);
    const shots = game.shots;
    const presented = seen.presented;

    key(game, 'KeyA', 'a');
    click(game);
    expect(game.screen).toBe('explanation');
    for (let i = 0; i < 14; i++) game.frame(0.1);
    expect(seen.cardReady).toBe(false);
    key(game, 'Space', ' ');
    expect(game.screen).toBe('explanation');

    game.frame(0.1);
    game.frame(0.1);
    expect(seen.cardReady).toBe(true);
    key(game, 'Space', ' ');
    expect(game.screen).toBe('playing');
    expect(seen.cardHides).toBeGreaterThanOrEqual(1);
    expect(seen.presented).toBe(presented + 1);
    // Neither the locked presses nor the dismissing one fired the blaster.
    expect(game.shots).toBe(shots);
  });

  it('the lock waits while the pause menu covers the card', () => {
    const { game, weapon, seen } = makeAnswering();
    weapon.hit = wrongOption(game);
    click(game);
    escape(game);
    expect(game.screen).toBe('paused');
    for (let i = 0; i < 30; i++) game.frame(0.1);
    escape(game);
    expect(game.screen).toBe('explanation');
    game.frame(0.016);
    expect(seen.cardReady).toBe(false);
    key(game, 'KeyA', 'a');
    expect(game.screen).toBe('explanation');
  });

  it('a restart removes the card and a waiting question', () => {
    const { game, weapon, seen } = makeAnswering();
    weapon.hit = wrongOption(game);
    click(game);
    const hides = seen.cardHides;
    escape(game);
    game.requestRestart();
    game.confirmRestart();
    expect(game.screen).toBe('playing');
    expect(seen.cardHides).toBeGreaterThan(hides);
  });
});

/** Frames of 0.1 s until `seconds` have passed, plus one frame, so float rounding never leaves a tick short. */
function runFor(game: Game, seconds: number): void {
  const frames = Math.round(seconds / 0.1) + 1;
  for (let i = 0; i < frames; i++) game.frame(0.1);
}

describe('Game candle', () => {
  it('a wrong answer in Zone 1 takes no wax', () => {
    const { game, weapon, hud } = makeAnswering();
    weapon.hit = wrongOption(game);
    click(game);
    expect(game.screen).toBe('explanation');
    game.frame(0.016);
    expect(hud.wax).toBe(MAX_WAX);
    expect(hud.dim).toBe(false);
  });

  it('setWax lowers the candle and the HUD follows on the next frame', () => {
    const { game, hud } = makePlaying();
    game.setWax(35);
    game.frame(0.016);
    expect(hud.wax).toBe(35);
    expect(hud.dim).toBe(false);
    game.setWax(90);
    game.frame(0.016);
    expect(hud.wax).toBe(90);
  });

  it('a candle out dims the screen for 1 s, then relights to 50 wax, resets the streak and shows one candleOut line', () => {
    const { game, hud } = makePlaying();
    game.host.answer(rightOption(game), ZONES[0].types);
    game.host.answer(rightOption(game), ZONES[0].types);
    const before = game.host.state;
    expect(before.streak).toBe(2);

    game.setWax(0);
    // The streak resets at once; the dim shows on the next frame and the candle stays at 0 while it lasts.
    expect(game.host.state.streak).toBe(0);
    game.frame(0.1);
    expect(hud.dim).toBe(true);
    expect(hud.wax).toBe(0);
    expect(NARRATOR_LINES.candleOut).toContain(hud.subtitle);

    runFor(game, DIM_SECONDS);
    expect(hud.dim).toBe(false);
    expect(hud.wax).toBe(RELIGHT_WAX);

    // Everything else stays: question, score, log, progress and the screen (requirement 11.10).
    const after = game.host.state;
    expect(after.current).toEqual(before.current);
    expect(after.score).toBe(before.score);
    expect(after.longestStreak).toBe(before.longestStreak);
    expect(after.log).toEqual(before.log);
    expect(game.screen).toBe('playing');
    expect(game.progress).toEqual({ zoneIndex: 0, correctInZone: 0, quotaAnswers: 0, levelComplete: false });
  });

  it('the dim is on for no longer than 1 second of play', () => {
    const { game, hud } = makePlaying();
    game.setWax(0);
    let dimFrames = 0;
    for (let i = 0; i < 20; i++) {
      game.frame(0.1);
      if (hud.dim === true) dimFrames += 1;
    }
    expect(dimFrames).toBeGreaterThan(0);
    expect(dimFrames * 0.1).toBeLessThanOrEqual(DIM_SECONDS + 1e-9);
    expect(hud.dim).toBe(false);
  });

  it('a candle out while the card is shown waits for the card to be dismissed', () => {
    const { game, weapon, hud } = makeAnswering();
    weapon.hit = wrongOption(game);
    click(game);
    expect(game.screen).toBe('explanation');
    game.setWax(0);
    const streakAfterWrong = game.host.state.streak;
    // The lock runs out and the card still shows: no dim yet, and the candle stays at 0 wax.
    runFor(game, 1.6);
    expect(game.screen).toBe('explanation');
    expect(hud.dim).toBe(false);
    expect(hud.wax).toBe(0);
    // The roast of the wrong answer shows in the subtitle bar while the card shows (requirement 25.2).
    expect(NARRATOR_LINES.wrong).toContain(hud.subtitle);

    key(game, 'Space', ' ');
    expect(game.screen).toBe('playing');
    game.frame(0.1);
    expect(hud.dim).toBe(true);
    expect(game.host.state.streak).toBe(streakAfterWrong);
    // The candleOut line waits behind the wrong answer lines in the queue and shows once they are done.
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      game.frame(0.1);
      if (hud.subtitle) seen.add(hud.subtitle);
    }
    expect(NARRATOR_LINES.candleOut.some((line) => seen.has(line))).toBe(true);
    expect(hud.dim).toBe(false);
    expect(hud.wax).toBe(RELIGHT_WAX);
  });

  it('the dim stands still under the pause menu', () => {
    const { game, hud } = makePlaying();
    game.setWax(0);
    game.frame(0.1);
    escape(game);
    for (let i = 0; i < 30; i++) game.frame(0.1);
    expect(hud.dim).toBe(true);
    expect(hud.wax).toBe(0);
    escape(game);
    runFor(game, DIM_SECONDS);
    expect(hud.dim).toBe(false);
    expect(hud.wax).toBe(RELIGHT_WAX);
  });

  it('a restart gives a full candle, no dim and no subtitle', () => {
    const { game, hud } = makePlaying();
    game.setWax(0);
    game.frame(0.1);
    escape(game);
    game.requestRestart();
    game.confirmRestart();
    expect(hud.wax).toBe(MAX_WAX);
    expect(hud.dim).toBe(false);
    expect(hud.subtitle).toBeNull();
  });

  it('the same seed gives the same candleOut line', () => {
    const lineFor = (seed: number): string | null | undefined => {
      const { game, hud } = makePlaying();
      game.startRun(seed);
      game.setWax(0);
      game.frame(0.1);
      return hud.subtitle;
    };
    expect(lineFor(7)).toBe(lineFor(7));
  });

  it('setWax does nothing before a run and ignores values that are not numbers', () => {
    const { game, hud } = makeGame();
    game.start();
    game.setWax(0);
    expect(hud.wax).toBeNull();
    game.play();
    game.setWax(Number.NaN);
    game.frame(0.1);
    expect(hud.wax).toBe(MAX_WAX);
  });
});

/** Fake zone worlds: which zones are defined, which are built, and what was built or swapped in. */
function fakeZones(defined: readonly ZoneId[], built: readonly ZoneId[], buildFails = false) {
  const state = {
    built: new Set<ZoneId>(built),
    activated: [] as ZoneId[],
    builds: [] as ZoneId[],
  };
  const zones: GameZones = {
    has: (zone) => defined.includes(zone),
    isBuilt: (zone) => state.built.has(zone),
    build: (zone) => {
      state.builds.push(zone);
      return buildFails ? Promise.reject(new Error('no model')) : Promise.resolve();
    },
    activate: (zone) => {
      state.activated.push(zone);
    },
    wispArea: (zone) => (defined.includes(zone) ? { x: 7, z: 8, halfWidth: 2, halfDepth: 1, y: 1.6 } : undefined),
  };
  return { zones, state };
}

function fakeTransitionView() {
  const seen = { shown: [] as string[], phases: [] as TransitionPhase[], resets: 0 };
  const view: GameTransitionView = {
    show: (name) => seen.shown.push(name),
    setPhase: (phase) => seen.phases.push(phase),
    reset: () => {
      seen.resets += 1;
    },
  };
  return { view, seen };
}

/** A game whose presenter records every present with its anchor, with zones and a view. */
function makeZoneGame(zones: GameZones | undefined, view: GameTransitionView | undefined) {
  const presented: { type: string; wispArea: unknown; speed: number }[] = [];
  const harness = makeAnswering({
    zones,
    transitionView: view,
    presenter: fakePresenter({
      begin: () => undefined,
      present: (current, anchor) => {
        presented.push({ type: current?.question.type ?? 'none', wispArea: anchor.wispArea, speed: anchor.wispMaxSpeed });
      },
      clear: () => undefined,
      onHit: (kind, ref) => (kind === TargetKind.Wisp ? ref : null),
    }),
  });
  return { ...harness, presented };
}

/** Shoots the right wisp, then lets the burst play, so the next step (a question or a zone change) has happened. */
function answerRightAndBurst(h: { game: Game; weapon: WeaponRecord }): void {
  h.weapon.hit = rightOption(h.game);
  click(h.game);
  runFor(h.game, 0.6);
}

/** Frames of 0.05 s until `done` is true or `limit` seconds pass. Returns the seconds used. */
function runUntil(game: Game, done: () => boolean, limit = 10): number {
  let time = 0;
  while (!done() && time < limit) {
    game.frame(0.05);
    time += 0.05;
  }
  return time;
}

describe('Game zone transition', () => {
  const both: ZoneId[] = ['graveyardGate', 'marketStreet'];

  it('starts the run in the first zone that has a world, with the quotas of the earlier zones counted', () => {
    const { zones, state } = fakeZones(['marketStreet'], ['marketStreet']);
    const { game, hud, presented } = makeZoneGame(zones, undefined);
    expect(state.activated).toEqual(['marketStreet']);
    expect(game.progress).toEqual({ zoneIndex: 1, correctInZone: 0, quotaAnswers: 2, levelComplete: false });
    expect(hud.orders).toEqual(['Market Street', ZONE_GOALS.marketStreet, 0, 3]);
    // The zone world's wisp area and the zone's own wisp speed.
    expect(presented.at(-1)).toMatchObject({ wispArea: { x: 7, z: 8 }, speed: ZONES[1].wispMaxSpeed });
    // Back to the title swaps the first zone in again, for the title fly through.
    game.frame(0.016);
    escape(game);
    game.quitToTitle();
    expect(state.activated).toEqual(['marketStreet', 'marketStreet']);
  });

  it('the answer that meets the quota shows the banner after the burst, instead of the next question', () => {
    const { zones } = fakeZones(both, both);
    const { view, seen } = fakeTransitionView();
    const h = makeZoneGame(zones, view);
    expect(h.game.progress.zoneIndex).toBe(0);
    answerRightAndBurst(h);
    expect(h.game.screen).toBe('playing');
    expect(h.presented).toHaveLength(2);

    answerRightAndBurst(h);
    expect(h.game.screen).toBe('zoneTransition');
    expect(seen.shown).toEqual(['Market Street']);
    // No new question while the zone changes, and the zone still shows 2 of 2.
    expect(h.presented).toHaveLength(2);
    expect(h.game.progress).toMatchObject({ zoneIndex: 0, correctInZone: 2 });
  });

  it('fades, swaps and teleports through activate, refills the candle, enters the next zone and presents the next question', () => {
    const { zones, state } = fakeZones(both, both);
    const { view, seen } = fakeTransitionView();
    const h = makeZoneGame(zones, view);
    h.game.setWax(40);
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    state.activated.length = 0;
    expect(h.game.screen).toBe('zoneTransition');

    const used = runUntil(h.game, () => h.game.screen === 'playing');
    // Banner 0.8 s, fade out 0.5 s, fade in 0.5 s: 1.8 s, and never past the 2 s of requirement 12.5.
    expect(used).toBeGreaterThan(1.6);
    expect(used).toBeLessThanOrEqual(2);
    expect(seen.phases).toEqual(['fadeOut', 'fadeIn', 'idle']);
    expect(state.activated).toEqual(['marketStreet']);
    expect(h.game.progress).toMatchObject({ zoneIndex: 1, correctInZone: 0, quotaAnswers: 2 });
    h.game.frame(0.016);
    expect(h.hud.wax).toBe(MAX_WAX);
    expect(h.hud.orders).toEqual(['Market Street', ZONE_GOALS.marketStreet, 0, 3]);
    // The next question shows once the fade is over, in the new zone, with its own wisp speed.
    expect(h.presented).toHaveLength(3);
    expect(h.presented.at(-1)?.speed).toBe(ZONES[1].wispMaxSpeed);
    expect(h.presented.at(-1)?.type).toBe('multipleChoice');
  });

  it('holds on black while the next zone is not built, and continues the moment it is', () => {
    const { zones, state } = fakeZones(both, ['graveyardGate']);
    const { view, seen } = fakeTransitionView();
    const h = makeZoneGame(zones, view);
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    // The build starts at the zone change when nothing started it earlier.
    expect(state.builds).toEqual(['marketStreet']);
    state.activated.length = 0;

    runFor(h.game, 6);
    expect(h.game.screen).toBe('zoneTransition');
    expect(seen.phases).toEqual(['fadeOut', 'hold']);
    expect(state.activated).toEqual([]);
    expect(h.game.progress.zoneIndex).toBe(0);

    state.built.add('marketStreet');
    const used = runUntil(h.game, () => h.game.screen === 'playing');
    expect(seen.phases).toEqual(['fadeOut', 'hold', 'fadeIn', 'idle']);
    expect(state.activated).toEqual(['marketStreet']);
    expect(h.game.progress.zoneIndex).toBe(1);
    // Only the fade in is left once the zone is ready.
    expect(used).toBeLessThanOrEqual(0.75);
  });

  it('skips the swap and goes on when the next zone has no world, and never touches the zone worlds', () => {
    const { zones, state } = fakeZones(['graveyardGate'], ['graveyardGate']);
    const { view } = fakeTransitionView();
    const h = makeZoneGame(zones, view);
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    state.activated.length = 0;
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.screen).toBe('playing');
    expect(state.builds).toEqual([]);
    expect(state.activated).toEqual([]);
    expect(h.game.progress.zoneIndex).toBe(1);
  });

  it('works without zone worlds or a view at all', () => {
    const h = makeZoneGame(undefined, undefined);
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    expect(h.game.screen).toBe('zoneTransition');
    const used = runUntil(h.game, () => h.game.screen === 'playing');
    expect(used).toBeLessThanOrEqual(2);
    expect(h.game.progress).toMatchObject({ zoneIndex: 1, correctInZone: 0 });
    expect(h.presented.at(-1)?.speed).toBe(ZONES[1].wispMaxSpeed);
  });

  it('does not hang on black when the next zone fails to build twice', async () => {
    const { zones, state } = fakeZones(both, ['graveyardGate'], true);
    const { view, seen } = fakeTransitionView();
    const h = makeZoneGame(zones, view);
    state.activated.length = 0;
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    // The first try, then one more.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(state.builds).toEqual(['marketStreet', 'marketStreet']);
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.screen).toBe('playing');
    expect(state.activated).toEqual([]);
    expect(seen.phases.at(-1)).toBe('idle');
    expect(h.game.progress.zoneIndex).toBe(1);
  });

  it('the burst before the zone change waits under the pause menu, and a restart cancels it', () => {
    const { zones } = fakeZones(both, both);
    const { view, seen } = fakeTransitionView();
    const h = makeZoneGame(zones, view);
    answerRightAndBurst(h);
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    escape(h.game);
    for (let i = 0; i < 20; i++) h.game.frame(0.1);
    expect(seen.shown).toEqual([]);
    h.game.requestRestart();
    h.game.confirmRestart();
    runFor(h.game, 2);
    expect(seen.shown).toEqual([]);
    expect(h.game.screen).toBe('playing');
    expect(h.game.progress.zoneIndex).toBe(0);
    expect(seen.resets).toBeGreaterThan(0);
  });

  it('the zone change counts time in real time and ignores the pause key', () => {
    const { zones } = fakeZones(both, both);
    const { view } = fakeTransitionView();
    const h = makeZoneGame(zones, view);
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    escape(h.game);
    expect(h.game.screen).toBe('zoneTransition');
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.screen).toBe('playing');
  });
});

describe('Game Zone 1, Graveyard Gate', () => {
  const both: ZoneId[] = ['graveyardGate', 'marketStreet'];

  it('starts the run in the Graveyard Gate with wisps that drift at 0.5 m/s or less (requirement 13.3)', () => {
    const { zones, state } = fakeZones(both, both);
    const h = makeZoneGame(zones, undefined);
    expect(state.activated).toEqual(['graveyardGate']);
    expect(h.game.progress.zoneIndex).toBe(0);
    expect(h.presented.at(-1)?.speed).toBeLessThanOrEqual(0.5);
    expect(h.presented.at(-1)?.type).toBe('multipleChoice');
  });

  it('shows the move, aim and shoot hints in the orders box from the first frame, and none in Market Street (requirement 13.5)', () => {
    const { zones } = fakeZones(both, both);
    const h = makeZoneGame(zones, undefined);
    // Before any frame ran: the run start already wrote the HUD.
    const hints = h.hud.orders?.[4] as readonly string[] | undefined;
    expect(hints).toBe(ZONE_HINTS.graveyardGate);
    for (const word of [/move/i, /aim/i, /shoot/i]) expect(hints?.some((hint) => word.test(hint))).toBe(true);
    h.game.frame(0.016);
    expect(h.hud.orders?.[4]).toBe(ZONE_HINTS.graveyardGate);
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.progress.zoneIndex).toBe(1);
    h.game.frame(0.016);
    expect(h.hud.orders).toEqual(['Market Street', ZONE_GOALS.marketStreet, 0, 3]);
  });

  it('puts Market Street behind the title again after a run in the Graveyard Gate', () => {
    const { zones, state } = fakeZones(both, both);
    const h = makeZoneGame(zones, undefined);
    state.activated.length = 0;
    escape(h.game);
    h.game.quitToTitle();
    expect(state.activated).toEqual([TITLE_ZONE]);
    expect(TITLE_ZONE).toBe('marketStreet');
  });
});

describe('Game results', () => {
  /**
   * Plays the last listed zone, the Bell Tower (the run starts there, as with the dev `?zone=4`), with right
   * answers only, through the victory banner to the results.
   */
  function playLevel() {
    const h = makeTower();
    for (let i = 0; i < ZONES[3].quota; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    runFor(h.game, VICTORY_SECONDS);
    return h;
  }

  it('completing the last zone in LEVEL_ZONES shows the victory banner, then releases the pointer lock and opens the results (requirement 18.1)', () => {
    const h = makeTower();
    const seen: string[] = [];
    h.game.onScreenChange = (state) => seen.push(state.name);
    const released = h.locks.released;
    for (let i = 0; i < ZONES[3].quota - 1; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    expect(h.game.screen).toBe('playing');
    click(h.game);
    runFor(h.game, 0.6);
    expect(h.game.progress.levelComplete).toBe(true);
    expect(h.game.screen).toBe('victory');
    expect(h.locks.released).toBe(released);
    runFor(h.game, VICTORY_SECONDS);
    expect(h.game.screen).toBe('results');
    expect(h.locks.released).toBe(released + 1);
    expect(seen).toEqual(['victory', 'results']);
  });

  it('builds the report from every answer in the session log (requirement 18.5)', () => {
    const h = playLevel();
    const report = h.game.learningReport();
    expect(report.answered).toBe(h.game.host.state.log.length);
    expect(report.answered).toBe(ZONES[3].quota);
    expect(report.correct).toBe(report.answered);
    expect(report.score).toBe(h.game.host.state.score);
  });

  it('the scene stands still behind the results and the blaster is hidden', () => {
    const h = playLevel();
    const before = h.worldDts.length;
    h.game.frame(0.05);
    expect(h.worldDts.at(-1)).toBe(0);
    expect(h.worldDts.length).toBe(before + 1);
    expect(h.weapon.visible).toBe(false);
  });

  it('"Play again" starts a new session with a new seed in Zone 1 and asks for the pointer lock (requirement 18.6)', () => {
    const h = playLevel();
    const seedsBefore = h.seeds.length;
    const lockBefore = h.locks.requested;
    h.game.playAgain();
    expect(h.game.screen).toBe('playing');
    expect(h.seeds).toHaveLength(seedsBefore + 1);
    expect(h.locks.requested).toBe(lockBefore + 1);
    expect(h.game.progress).toEqual({ zoneIndex: 0, correctInZone: 0, quotaAnswers: 0, levelComplete: false });
    expect(h.game.host.state.log).toHaveLength(0);
    expect(h.game.host.state.score).toBe(0);
  });

  it('"Play again" does nothing outside the results', () => {
    const { game, seeds } = makePlaying();
    game.playAgain();
    expect(seeds).toHaveLength(1);
    expect(game.screen).toBe('playing');
  });
});

/** A fake skeleton pool: records what `Game` asked of it. */
function fakeSkeletons() {
  const seen = {
    spawns: 0,
    spawnResults: [] as boolean[],
    updates: [] as number[],
    hits: [] as number[],
    collapsed: [] as number[],
    collapseAll: 0,
    clears: 0,
    touching: 0,
    contactCalls: 0,
    target: false,
    /** How many skeletons `collapseInRange` reports as collapsed. */
    collapseResult: 0,
  };
  const skeletons: GameSkeletons = {
    spawn: () => {
      seen.spawns += 1;
      return seen.spawnResults.shift() ?? true;
    },
    update: (dt) => {
      seen.updates.push(dt);
    },
    writeTargets: (targets) => {
      if (!seen.target) return;
      const t = targets.count;
      targets.kind[t] = TargetKind.Skeleton;
      targets.ref[t] = 2;
      targets.count = t + 1;
    },
    hit: (ref) => {
      seen.hits.push(ref);
    },
    contact: () => {
      seen.contactCalls += 1;
      return seen.touching;
    },
    collapseInRange: (radius) => {
      seen.collapsed.push(radius);
      return seen.collapseResult;
    },
    collapseAll: () => {
      seen.collapseAll += 1;
    },
    clearAll: () => {
      seen.clears += 1;
    },
  };
  return { skeletons, seen };
}

/** Market Street is zone index 1: the dev start zone puts the run there. */
const IN_MARKET = { freeCamera: false, endFrame: () => undefined, startZone: 1 };

describe('Game skeletons', () => {
  it('spawns one skeleton every 8 seconds in Market Street, up to the cap, and none in the Graveyard Gate', () => {
    const market = fakeSkeletons();
    const m = makeAnswering({ dev: IN_MARKET, skeletons: market.skeletons });
    runFor(m.game, 7.5);
    expect(market.seen.spawns).toBe(0);
    runFor(m.game, 1);
    expect(market.seen.spawns).toBe(1);
    runFor(m.game, 8);
    expect(market.seen.spawns).toBe(2);
    runFor(m.game, 8);
    expect(market.seen.spawns).toBe(3);
    // At the cap of 3 (the director counts bone piles too) nothing more spawns.
    runFor(m.game, 30);
    expect(market.seen.spawns).toBe(3);

    const yard = fakeSkeletons();
    const y = makeAnswering({ skeletons: yard.skeletons });
    runFor(y.game, 30);
    expect(yard.seen.spawns).toBe(0);
    expect(yard.seen.updates.length).toBeGreaterThan(0);
  });

  it('a spawn that finds no point is tried again after half a second, not after a whole interval', () => {
    const { skeletons, seen } = fakeSkeletons();
    seen.spawnResults.push(false);
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    runFor(h.game, 8.1);
    expect(seen.spawns).toBe(1);
    runFor(h.game, 0.6);
    expect(seen.spawns).toBe(2);
    runFor(h.game, 7);
    expect(seen.spawns).toBe(2);
  });

  it('steps the skeletons on simulation time, which stands still while paused', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    seen.updates.length = 0;
    h.game.frame(0.05);
    expect(seen.updates).toEqual([0.05]);
    escape(h.game);
    h.game.frame(0.05);
    expect(seen.updates.at(-1)).toBe(0);
  });

  it('a shot that hits a skeleton knocks it back and gives the kit no answer', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    seen.target = true;
    h.game.frame(0.016);
    // The skeleton sphere is the last one in the set.
    h.weapon.hit = h.game.targets.count - 1;
    click(h.game);
    expect(seen.hits).toEqual([2]);
    expect(h.game.host.state.log).toHaveLength(0);
    expect(h.game.progress.correctInZone).toBe(0);
    expect(h.game.screen).toBe('playing');
  });

  it('a correct answer collapses the skeletons within 10 m', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    expect(seen.collapsed).toEqual([10]);
    expect(seen.collapseAll).toBe(0);
  });

  it('a wrong answer collapses nothing', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    h.weapon.hit = wrongOption(h.game);
    click(h.game);
    expect(seen.collapsed).toEqual([]);
  });

  it('the answer that meets the quota collapses every skeleton, and the zone change removes them all', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    const clears = seen.clears;
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    expect(seen.collapseAll).toBe(0);
    expect(seen.clears).toBe(clears);
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    expect(seen.collapseAll).toBe(1);
    // The burst plays, then the zone changes (Market Street is no longer the last zone): every skeleton and
    // bone pile goes, before the banner shows.
    expect(seen.clears).toBe(clears);
    const spawns = seen.spawns;
    runFor(h.game, 0.7);
    expect(h.game.screen).toBe('zoneTransition');
    expect(seen.clears).toBeGreaterThan(clears);
    // No skeleton spawns after the quota.
    expect(seen.spawns).toBe(spawns);
  });

  it('the Crypt quota collapses every skeleton, and the zone change removes them all', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeCrypt({ skeletons });
    const clears = seen.clears;
    click(h.game);
    runFor(h.game, 0.6);
    expect(seen.collapseAll).toBe(0);
    click(h.game);
    expect(seen.collapseAll).toBe(1);
    expect(seen.clears).toBe(clears);
    runFor(h.game, 0.7);
    // The Crypt is no longer the last zone: the zone change to the Bell Tower starts.
    expect(h.game.screen).toBe('zoneTransition');
    expect(seen.clears).toBeGreaterThan(clears);
    // No skeleton spawns after the quota.
    const spawns = seen.spawns;
    runFor(h.game, 1);
    expect(seen.spawns).toBe(spawns);
  });

  it('removes every skeleton when a zone completes, and the next zone starts its own spawn timer', () => {
    const { skeletons, seen } = fakeSkeletons();
    const { zones } = fakeZones(['graveyardGate', 'marketStreet'], ['graveyardGate', 'marketStreet']);
    const { view } = fakeTransitionView();
    const h = makeAnswering({ skeletons, zones, transitionView: view });
    // Zone 1 spawns none, however long it lasts.
    runFor(h.game, 12);
    expect(seen.spawns).toBe(0);
    const clears = seen.clears;
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    expect(seen.clears).toBeGreaterThan(clears);
    expect(h.game.screen).toBe('zoneTransition');
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.progress.zoneIndex).toBe(1);
    runFor(h.game, 7);
    expect(seen.spawns).toBe(0);
    runFor(h.game, 1.5);
    expect(seen.spawns).toBe(1);
  });

  it('a touch takes 10 wax per skeleton, and none while paused', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    seen.touching = 1;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX - 10);
    // The skeleton's own cooldown stops a second touch; the fake reports none now.
    seen.touching = 0;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX - 10);

    seen.touching = 2;
    escape(h.game);
    const calls = seen.contactCalls;
    h.game.frame(0.05);
    expect(seen.contactCalls).toBe(calls);
    expect(h.hud.wax).toBe(MAX_WAX - 10);

    escape(h.game);
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX - 10 - 20);
  });

  it('a new run, Quit to title and a restart remove every skeleton', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    let clears = seen.clears;
    h.game.startRun(5);
    expect(seen.clears).toBeGreaterThan(clears);
    clears = seen.clears;
    escape(h.game);
    h.game.quitToTitle();
    expect(seen.clears).toBeGreaterThan(clears);
    // The title spawns none, however long it runs.
    const spawns = seen.spawns;
    runFor(h.game, 20);
    expect(seen.spawns).toBe(spawns);
  });

  it('relaxed mode spawns no skeleton', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons, settings: { ...DEFAULT_SETTINGS, relaxed: true } });
    runFor(h.game, 30);
    expect(seen.spawns).toBe(0);
  });

  it('switching relaxed mode on mid zone removes every skeleton at once and spawns no more (27.7)', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    runFor(h.game, 8.1);
    expect(seen.spawns).toBe(1);
    const clears = seen.clears;
    h.game.changeSettings({ ...DEFAULT_SETTINGS, relaxed: true });
    expect(seen.clears).toBe(clears + 1);
    runFor(h.game, 30);
    expect(seen.spawns).toBe(1);
  });

  it('switching relaxed mode off again brings no skeleton back mid zone; the next zone spawns again', () => {
    const { skeletons, seen } = fakeSkeletons();
    const { zones } = fakeZones(['graveyardGate', 'marketStreet'], ['graveyardGate', 'marketStreet']);
    const { view } = fakeTransitionView();
    const h = makeAnswering({ skeletons, zones, transitionView: view });
    h.game.changeSettings({ ...DEFAULT_SETTINGS, relaxed: true });
    h.game.changeSettings(DEFAULT_SETTINGS);
    runFor(h.game, 12);
    expect(seen.spawns).toBe(0);
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.progress.zoneIndex).toBe(1);
    runFor(h.game, 8.5);
    expect(seen.spawns).toBe(1);
  });

  it('switching relaxed mode off mid Market Street does not spawn until the next zone', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    h.game.changeSettings({ ...DEFAULT_SETTINGS, relaxed: true });
    h.game.changeSettings(DEFAULT_SETTINGS);
    runFor(h.game, 30);
    expect(seen.spawns).toBe(0);
  });

  it('switching relaxed mode on mid zone fills a lit candle again (27.3)', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons });
    seen.touching = 1;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX - 10);
    seen.touching = 0;
    h.game.changeSettings({ ...DEFAULT_SETTINGS, relaxed: true });
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX);
  });

  it('a skeleton touch takes no wax in relaxed mode', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons, settings: { ...DEFAULT_SETTINGS, relaxed: true } });
    seen.touching = 2;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX);
  });

  it('the HUD hides the ability row exactly while relaxed mode is on (27.6)', () => {
    const h = makeAnswering();
    expect(h.hud.abilitiesHidden).toBe(false);
    h.game.changeSettings({ ...DEFAULT_SETTINGS, relaxed: true });
    h.game.frame(0.016);
    expect(h.hud.abilitiesHidden).toBe(true);
    h.game.changeSettings(DEFAULT_SETTINGS);
    h.game.frame(0.016);
    expect(h.hud.abilitiesHidden).toBe(false);
    const relaxedFromStart = makeAnswering({ settings: { ...DEFAULT_SETTINGS, relaxed: true } });
    expect(relaxedFromStart.hud.abilitiesHidden).toBe(true);
  });
});

/**
 * A game whose every pick is of `type` (the dev `?type=`), with a presenter fake that answers the next
 * hit with `respond(question)`, so a puzzle answer takes the same path as a shot on a wisp.
 */
function makePuzzle(type: 'numeric' | 'order' | 'match', respond: (game: Game) => AnswerResponse) {
  const seen = {
    resets: 0,
    keys: [] as string[],
    bursts: [] as number[][],
    puffs: [] as number[][],
    card: null as CardContent | null,
    cards: 0,
    presented: 0,
  };
  let typing = false;
  let gameRef: Game | null = null;
  const presenter = fakePresenter(
    {
      begin: () => undefined,
      present: () => {
        seen.presented += 1;
        typing = type === 'numeric';
      },
      clear: () => undefined,
      onHit: () => respond(gameRef!),
    },
    {
      answerPoint: (out) => {
        out.x = 7;
        out.y = 8;
        out.z = 9;
        return true;
      },
      resetPuzzle: () => {
        seen.resets += 1;
      },
      // One shootable target, the way a candle writes its sphere.
      writeTargets: (targets) => {
        targets.kind[0] = TargetKind.Candle;
        targets.ref[0] = 0;
        targets.count = 1;
      },
      onKey: (k) => {
        seen.keys.push(k);
        return k === 'Enter' ? respond(gameRef!) : null;
      },
    },
  );
  // `typing` follows the question on screen, so it is a getter on the finished fake.
  Object.defineProperty(presenter, 'typing', { get: () => typing });
  const harness = makePlaying({
    presenter,
    dev: { freeCamera: false, endFrame: () => undefined, forceType: type },
    vfx: {
      burstCorrect: (x, y, z) => seen.bursts.push([x, y, z]),
      puffWrong: (x, y, z) => seen.puffs.push([x, y, z]),
      update: () => undefined,
      clear: () => undefined,
    },
    card: {
      show: (content) => {
        seen.cards += 1;
        seen.card = content;
      },
      setReady: () => undefined,
      hide: () => undefined,
    },
  });
  gameRef = harness.game;
  // One frame lets the presenter write its target, and a shot hits it.
  harness.game.frame(0.016);
  harness.weapon.hit = 0;
  return { ...harness, seen };
}

describe('Game puzzle answers', () => {
  it('a wrong order answer resets the puzzle, puffs at its middle and shows the card with the order (requirements 8.10, 9.8)', () => {
    const wrong = (game: Game): AnswerResponse => {
      const q = game.host.state.current?.question;
      if (q?.type !== 'order') throw new Error('expected an order question');
      return [...q.correctOrder].reverse();
    };
    const { game, seen } = makePuzzle('order', wrong);
    expect(game.host.state.current?.question.type).toBe('order');
    click(game);
    expect(game.screen).toBe('explanation');
    expect(seen.resets).toBe(1);
    expect(seen.puffs).toEqual([[7, 8, 9]]);
    expect(seen.cards).toBe(1);
    expect(seen.card?.rightAnswer.startsWith('Right answer: ')).toBe(true);
    expect(seen.card?.rightAnswer).toContain(', then ');
    expect(game.progress.correctInZone).toBe(0);
  });

  it('a correct answer of a type outside the zone filter counts toward the quota like any other (9.10, 9.11, 14.4)', () => {
    const right = (game: Game): AnswerResponse => {
      const q = game.host.state.current?.question;
      if (q?.type !== 'numeric') throw new Error('expected a numeric question');
      return String(q.answer);
    };
    // Zone 1 prefers multiple choice only; a numeric question is a fallback there.
    expect(ZONES[0].types).not.toContain('numeric');
    const { game, seen } = makePuzzle('numeric', right);
    expect(game.host.state.current?.question.type).toBe('numeric');
    key(game, 'Enter', 'Enter');
    expect(seen.keys).toEqual(['Enter']);
    expect(seen.bursts).toEqual([[7, 8, 9]]);
    expect(game.progress.correctInZone).toBe(1);
    expect(game.progress.quotaAnswers).toBe(1);
    expect(game.host.state.streak).toBe(1);
    expect(seen.resets).toBe(0);
  });

  it('typing on a numeric question goes to the keypad and fires nothing, digits included (9.9)', () => {
    const { game, seen } = makePuzzle('numeric', () => '0');
    const shots = game.shots;
    key(game, 'Digit3', '3');
    key(game, 'Slash', '/');
    key(game, 'Space', ' ');
    key(game, 'Backspace', 'Backspace');
    expect(seen.keys).toEqual(['3', '/', ' ', 'Backspace']);
    expect(game.shots).toBe(shots);
  });

  it('digit keys fire at the Nth target while no keypad is typing (9.9)', () => {
    const { game, seen, weapon } = makePuzzle('order', () => [0]);
    weapon.nth[2] = 0;
    const shots = game.shots;
    key(game, 'Digit2', '2');
    expect(seen.keys).toEqual([]);
    expect(game.shots).toBe(shots + 1);
  });
});

/** The right answer to the question on screen, whatever its type (read from the pack data, not from the kit result). */
function rightResponse(game: Game): AnswerResponse {
  const q = game.host.state.current?.question;
  if (q === undefined) throw new Error('no question');
  switch (q.type) {
    case 'multipleChoice':
      return q.correctIndex;
    case 'numeric':
      return String(q.answer);
    case 'order':
      return q.correctOrder;
    case 'match':
      return Object.fromEntries(q.pairs.map((pair) => [pair.left, pair.right]));
  }
}

/** A wrong answer of the right shape for the question on screen. */
function wrongResponse(game: Game): AnswerResponse {
  const q = game.host.state.current?.question;
  if (q === undefined) throw new Error('no question');
  switch (q.type) {
    case 'multipleChoice':
      return (q.correctIndex + 1) % q.options.length;
    case 'numeric':
      return '9999999';
    case 'order':
      return [...q.correctOrder].reverse();
    case 'match':
      return Object.fromEntries(q.pairs.map((pair, i) => [pair.left, q.pairs[(i + 1) % q.pairs.length]!.right]));
  }
}

/** A game that starts in the Crypt (the dev `?zone=3`), with fakes that record the anchor of each question and the doors. */
function makeCrypt(overrides: Partial<GameContext> = {}) {
  const seen = { presented: [] as { type: QuestionType; anchor: PresentAnchor }[], resets: 0 };
  const doors = { opened: [] as CryptOpening[], closes: 0, updates: [] as number[] };
  const cryptDoors: GameCryptDoors = {
    open: (id) => doors.opened.push(id),
    closeAll: () => {
      doors.closes += 1;
    },
    update: (dt) => doors.updates.push(dt),
  };
  const all: ZoneId[] = ['graveyardGate', 'marketStreet', 'crypt'];
  const { zones } = fakeZones(all, all);
  zones.cryptDoors = () => cryptDoors;
  const answer = { next: 'right' as 'right' | 'wrong' };
  let gameRef: Game | null = null;
  const presenter = fakePresenter(
    {
      begin: () => undefined,
      present: (current, anchor) => {
        if (current !== null) seen.presented.push({ type: current.question.type, anchor });
      },
      clear: () => undefined,
      onHit: () => (answer.next === 'right' ? rightResponse(gameRef!) : wrongResponse(gameRef!)),
    },
    {
      answerPoint: (out) => {
        out.x = 7;
        out.y = 8;
        out.z = 9;
        return true;
      },
      resetPuzzle: () => {
        seen.resets += 1;
      },
      // One shootable target, the way a candle or a wisp writes its sphere.
      writeTargets: (targets) => {
        targets.kind[0] = TargetKind.Candle;
        targets.ref[0] = 0;
        targets.count = 1;
      },
    },
  );
  const harness = makePlaying({
    zones,
    presenter,
    dev: { freeCamera: false, endFrame: () => undefined, startZone: 2 },
    ...overrides,
  });
  gameRef = harness.game;
  harness.game.frame(0.016);
  harness.weapon.hit = 0;
  return { ...harness, seen, doors, answer };
}

describe('Game Crypt stations', () => {
  it('starts with every station closed and presents the first question at the station the router picks (15.2, 15.3)', () => {
    const { game, seen } = makeCrypt();
    expect(game.progress).toMatchObject({ zoneIndex: 2, correctInZone: 0 });
    expect(game.cryptState).toEqual(createCrypt());
    const type = game.host.state.current!.question.type;
    const expected = routeQuestion(createCrypt(), type);
    expect(game.routedStation).toBe(expected);
    expect(seen.presented.at(-1)?.anchor).toBe(CRYPT_PRESENT_ANCHORS[expected]);
    expect(seen.presented.at(-1)?.type).toBe(type);
  });

  it('a correct answer opens the station of the question, and the next question goes to a closed one (15.3, 15.4)', () => {
    const { game, seen, doors, weapon } = makeCrypt();
    const first = game.routedStation!;
    weapon.hit = 0;
    click(game);
    expect(game.cryptState.open[first]).toBe(true);
    expect(doors.opened).toEqual([first]);
    expect(exitOpen(game.cryptState)).toBe(false);
    runFor(game, 0.6);
    expect(game.screen).toBe('playing');
    const second = game.routedStation!;
    expect(second).not.toBe(first);
    expect(game.cryptState.open[second]).toBe(false);
    expect(seen.presented.at(-1)?.anchor).toBe(CRYPT_PRESENT_ANCHORS[second]);
  });

  it('a wrong answer keeps the station closed, resets the puzzle and shows the card (15.5)', () => {
    const { game, seen, doors, answer } = makeCrypt();
    answer.next = 'wrong';
    click(game);
    expect(game.screen).toBe('explanation');
    expect(game.cryptState).toEqual(createCrypt());
    expect(doors.opened).toEqual([]);
    expect(seen.resets).toBe(1);
    expect(game.progress.correctInZone).toBe(0);
    // The card goes, and the next question is routed to a closed station again.
    runFor(game, 1.6);
    key(game, 'Space', ' ');
    expect(game.screen).toBe('playing');
    expect(game.routedStation).not.toBeNull();
    expect(game.cryptState.open[game.routedStation!]).toBe(false);
  });

  it('opens the exit with the second station and completes the Zone (15.6)', () => {
    const { game, doors } = makeCrypt();
    const first = game.routedStation!;
    click(game);
    runFor(game, 0.6);
    const second = game.routedStation!;
    expect(doors.opened).toEqual([first]);
    click(game);
    expect(doors.opened).toEqual([first, second, 'exit']);
    expect(exitOpen(game.cryptState)).toBe(true);
    // The Bell Tower follows the Crypt, so its quota of 2 starts the zone change after the burst.
    expect(game.progress).toMatchObject({ zoneIndex: 2, correctInZone: 2, levelComplete: false });
    runFor(game, 0.6);
    expect(game.screen).toBe('zoneTransition');
  });

  it('the zone change after Market Street builds and activates the Crypt, and finishing the Crypt leads to the Bell Tower (12.1)', () => {
    const { zones, state } = fakeZones(['graveyardGate', 'marketStreet', 'crypt'], ['graveyardGate', 'marketStreet']);
    zones.cryptDoors = () => ({ open: () => undefined, closeAll: () => undefined, update: () => undefined });
    const h = makeCrypt({ zones, dev: { freeCamera: false, endFrame: () => undefined, startZone: 1 } });
    expect(h.game.progress).toMatchObject({ zoneIndex: 1, correctInZone: 0 });
    for (let i = 0; i < ZONES[1].quota; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    // Market Street is complete but is not the end of the level any more: the zone change starts and builds the Crypt.
    expect(h.game.screen).toBe('zoneTransition');
    expect(h.game.progress).toMatchObject({ zoneIndex: 1, correctInZone: ZONES[1].quota, levelComplete: false });
    expect(state.builds).toEqual(['crypt']);
    state.built.add('crypt');
    state.activated.length = 0;
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(state.activated).toEqual(['crypt']);
    expect(h.game.progress).toMatchObject({ zoneIndex: 2, correctInZone: 0, levelComplete: false });
    expect(h.game.routedStation).not.toBeNull();
    // Both Crypt answers complete the zone; the level goes on in the Bell Tower.
    for (let i = 0; i < ZONES[2].quota; i++) {
      expect(h.game.screen).toBe('playing');
      click(h.game);
      runFor(h.game, 0.6);
    }
    expect(h.game.progress.levelComplete).toBe(false);
    expect(h.game.screen).toBe('zoneTransition');
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.progress).toMatchObject({ zoneIndex: 3, correctInZone: 0, levelComplete: false });
  });

  it('a wrong answer between two right ones leaves the exit shut until the second right one', () => {
    const { game, doors, answer } = makeCrypt();
    click(game);
    runFor(game, 0.6);
    answer.next = 'wrong';
    click(game);
    runFor(game, 1.6);
    key(game, 'Space', ' ');
    expect(doors.opened).toHaveLength(1);
    expect(exitOpen(game.cryptState)).toBe(false);
    answer.next = 'right';
    click(game);
    expect(doors.opened.at(-1)).toBe('exit');
    expect(doors.opened).toHaveLength(3);
  });

  it('a new run closes every station and the doors again (15.2)', () => {
    const { game, doors } = makeCrypt();
    click(game);
    expect(game.cryptState.open[doors.opened[0] as 'orderDoor' | 'matchDoor' | 'numericAltar']).toBe(true);
    const closes = doors.closes;
    game.startRun(7, 2);
    expect(game.cryptState).toEqual(createCrypt());
    expect(doors.closes).toBe(closes + 1);
  });

  it('routes nothing outside the Crypt', () => {
    const { game } = makeAnswering();
    expect(game.routedStation).toBeNull();
    expect(game.cryptState).toEqual(createCrypt());
  });

  it('steps the doors on simulation time, which stands still while paused', () => {
    const { game, doors } = makeCrypt();
    doors.updates.length = 0;
    game.frame(0.05);
    expect(doors.updates).toEqual([0.05]);
    escape(game);
    game.frame(0.05);
    expect(doors.updates.at(-1)).toBe(0);
  });

  it('runs the skeleton pressure at a cap of 2 in the Crypt (15.8)', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeCrypt({ skeletons });
    runFor(h.game, 7.5);
    expect(seen.spawns).toBe(0);
    runFor(h.game, 1);
    expect(seen.spawns).toBe(1);
    runFor(h.game, 8);
    expect(seen.spawns).toBe(2);
    // At the cap nothing more spawns, however long the player stays.
    runFor(h.game, 30);
    expect(seen.spawns).toBe(2);
  });
});

/** A fake warden: records the cracks, the volleys and the defeat, and how many seeds touch the player next. */
function fakeBoss() {
  const seen = {
    cracks: [] as number[],
    volleys: 0,
    contacts: 0,
    contactCalls: 0,
    defeats: 0,
    resets: 0,
    calms: 0,
    head: { x: 5, y: 3, z: -9 },
    skeletonClearsAtDefeat: -1,
  };
  const boss: GameBoss = {
    setCrackStage: (stage) => seen.cracks.push(stage),
    startVolley: () => {
      seen.volleys += 1;
    },
    seedContact: () => {
      seen.contactCalls += 1;
      const n = seen.contacts;
      seen.contacts = 0;
      return n;
    },
    defeat: (out) => {
      seen.defeats += 1;
      out.x = seen.head.x;
      out.y = seen.head.y;
      out.z = seen.head.z;
    },
    reset: () => {
      seen.resets += 1;
    },
    calm: () => {
      seen.calms += 1;
    },
  };
  return { boss, seen };
}

function fakeVictoryView() {
  const seen = { shows: 0, resets: 0 };
  const view: GameVictoryView = {
    show: () => {
      seen.shows += 1;
    },
    reset: () => {
      seen.resets += 1;
    },
  };
  return { view, seen };
}

/** A game that starts in the Bell Tower (the dev `?zone=4`) with a fake warden, a fake banner and a recording VFX pool. */
function makeTower(overrides: Partial<GameContext> = {}) {
  const warden = fakeBoss();
  const banner = fakeVictoryView();
  const bursts: number[][] = [];
  const h = makeCrypt({
    dev: { freeCamera: false, endFrame: () => undefined, startZone: 3 },
    boss: warden.boss,
    victoryView: banner.view,
    vfx: {
      burstCorrect: (x, y, z) => bursts.push([x, y, z]),
      puffWrong: () => undefined,
      update: () => undefined,
      clear: () => undefined,
    },
    ...overrides,
  });
  return { ...h, warden: warden.seen, banner: banner.seen, bursts };
}

/** A wrong answer, then the card is dismissed after its 1.5 s lock, so the next question shows. */
function wrongAndDismiss(h: ReturnType<typeof makeTower>): void {
  h.answer.next = 'wrong';
  click(h.game);
  runFor(h.game, 1.6);
  key(h.game, 'Space', ' ');
  h.answer.next = 'right';
}

describe('Game Bell Tower and the Pumpkin Warden', () => {
  it('starts the fight with a full boss bar and an uncracked shell, in phase 1 (16.4)', () => {
    const h = makeTower();
    h.game.frame(0.016);
    expect(h.game.progress).toMatchObject({ zoneIndex: 3, correctInZone: 0 });
    expect(h.hud.boss).toBe(3);
    expect(h.warden.cracks).toEqual([]);
    expect(h.warden.resets).toBeGreaterThan(0);
    expect(h.hud.orders?.[0]).toBe('Bell Tower');
  });

  it('shows no boss bar outside the Bell Tower and starts no volley on a wrong answer there', () => {
    const warden = fakeBoss();
    const h = makeAnswering({ boss: warden.boss });
    h.game.frame(0.016);
    expect(h.hud.boss).toBeNull();
    h.weapon.hit = wrongOption(h.game);
    click(h.game);
    expect(warden.seen.volleys).toBe(0);
    expect(warden.seen.cracks).toEqual([]);
  });

  it('a correct answer cracks the shell one more stage and empties one segment, phase by phase (16.5)', () => {
    const h = makeTower();
    click(h.game);
    expect(h.warden.cracks).toEqual([1]);
    runFor(h.game, 0.6);
    expect(h.hud.boss).toBe(2);
    click(h.game);
    expect(h.warden.cracks).toEqual([1, 2]);
    runFor(h.game, 0.6);
    expect(h.hud.boss).toBe(1);
    expect(h.game.screen).toBe('playing');
    expect(h.warden.defeats).toBe(0);
  });

  it('a wrong answer throws one volley, shows the card, keeps the phase and presents the next question (16.6, 16.7)', () => {
    const h = makeTower();
    const asked = h.game.host.state.log.length;
    const presented = h.seen.presented.length;
    h.answer.next = 'wrong';
    click(h.game);
    expect(h.warden.volleys).toBe(1);
    expect(h.game.screen).toBe('explanation');
    expect(h.warden.cracks).toEqual([]);
    expect(h.game.progress).toMatchObject({ zoneIndex: 3, correctInZone: 0 });
    h.game.frame(0.016);
    expect(h.hud.boss).toBe(3);
    runFor(h.game, 1.6);
    key(h.game, 'Space', ' ');
    expect(h.game.screen).toBe('playing');
    expect(h.game.host.state.log).toHaveLength(asked + 1);
    expect(h.seen.presented.length).toBe(presented + 1);
    expect(h.game.host.state.current).not.toBeNull();
  });

  it('a wrong answer in a later phase leaves the cracks as they are', () => {
    const h = makeTower();
    click(h.game);
    runFor(h.game, 0.6);
    wrongAndDismiss(h);
    expect(h.warden.cracks).toEqual([1]);
    h.game.frame(0.016);
    expect(h.hud.boss).toBe(2);
    expect(h.game.progress).toMatchObject({ zoneIndex: 3, correctInZone: 1 });
    expect(h.warden.volleys).toBe(1);
  });

  it('a seed that touches the player takes 5 wax each, and none while paused (16.8)', () => {
    const h = makeTower();
    h.warden.contacts = 1;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX - SEED_WAX);
    h.warden.contacts = 0;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX - SEED_WAX);

    h.warden.contacts = 2;
    escape(h.game);
    const calls = h.warden.contactCalls;
    h.game.frame(0.05);
    expect(h.warden.contactCalls).toBe(calls);
    expect(h.hud.wax).toBe(MAX_WAX - SEED_WAX);
    escape(h.game);
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX - SEED_WAX * 3);
  });

  it('seeds are not looked for outside the Bell Tower', () => {
    const warden = fakeBoss();
    const h = makeAnswering({ boss: warden.boss });
    warden.seen.contacts = 3;
    h.game.frame(0.05);
    expect(warden.seen.contactCalls).toBe(0);
    expect(h.hud.wax).toBe(MAX_WAX);
  });

  it('a seed that touches the player takes no wax in relaxed mode (27.2, 27.3)', () => {
    const h = makeTower({ settings: { ...DEFAULT_SETTINGS, relaxed: true } });
    h.warden.contacts = 2;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX);
  });

  it('switching relaxed mode on in the Bell Tower calms the warden once and seeds then take no wax (27.2)', () => {
    const h = makeTower();
    expect(h.warden.calms).toBe(0);
    h.game.changeSettings({ ...DEFAULT_SETTINGS, relaxed: true });
    expect(h.warden.calms).toBe(1);
    // Settings that do not switch relaxed on leave the warden alone.
    h.game.changeSettings({ ...DEFAULT_SETTINGS, relaxed: true, sensitivity: 2 });
    expect(h.warden.calms).toBe(1);
    h.warden.contacts = 3;
    h.game.frame(0.05);
    expect(h.hud.wax).toBe(MAX_WAX);
  });

  it('runs the skeleton pressure at a cap of 2 during the fight (16.13)', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeTower({ skeletons });
    runFor(h.game, 8.1);
    expect(seen.spawns).toBe(1);
    runFor(h.game, 8);
    expect(seen.spawns).toBe(2);
    runFor(h.game, 30);
    expect(seen.spawns).toBe(2);
  });

  it('the third phase clears the skeletons, bursts the warden into candy and shows VICTORY! (16.9, 10.12)', () => {
    const { skeletons, seen } = fakeSkeletons();
    const h = makeTower({ skeletons });
    for (let i = 0; i < ZONES[3].quota - 1; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    const bursts = h.bursts.length;
    const clears = seen.clears;
    click(h.game);
    // The last answer collapses every skeleton at once, and its own burst plays.
    expect(seen.collapseAll).toBe(1);
    expect(h.warden.cracks.at(-1)).toBe(3);
    expect(h.warden.defeats).toBe(0);
    expect(h.banner.shows).toBe(0);
    runFor(h.game, 0.6);
    expect(h.game.screen).toBe('victory');
    expect(seen.clears).toBeGreaterThan(clears);
    expect(h.warden.defeats).toBe(1);
    expect(h.banner.shows).toBe(1);
    // The candy bursts at the warden's head and down his length, after the burst of the answer itself.
    const candy = h.bursts.slice(bursts + 1);
    expect(candy).toHaveLength(VICTORY_BURSTS);
    expect(candy[0]).toEqual([h.warden.head.x, h.warden.head.y, h.warden.head.z]);
    expect(candy[2]![1]!).toBeLessThan(candy[0]![1]!);
    // The boss bar is empty and no skeleton spawns during the banner.
    h.game.frame(0.016);
    expect(h.hud.boss).toBe(0);
    const spawns = seen.spawns;
    runFor(h.game, 3);
    expect(seen.spawns).toBe(spawns);
  });

  it('shows the banner for 4 seconds of real time, and then the results (16.10)', () => {
    const h = makeTower();
    for (let i = 0; i < ZONES[3].quota; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    expect(h.game.screen).toBe('victory');
    const released = h.locks.released;
    // Just under 4 s: still the banner. The frame clamps at 0.1 s, so 3.5 s take 35 frames.
    runFor(h.game, VICTORY_SECONDS - 0.7);
    expect(h.game.screen).toBe('victory');
    expect(h.locks.released).toBe(released);
    runFor(h.game, 1);
    expect(h.game.screen).toBe('results');
    expect(h.locks.released).toBe(released + 1);
    expect(h.game.progress.levelComplete).toBe(true);
  });

  it('more candy falls once a second while the banner shows, above where the warden stood', () => {
    const h = makeTower();
    for (let i = 0; i < ZONES[3].quota; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    expect(h.game.screen).toBe('victory');
    const before = h.bursts.length;
    runFor(h.game, VICTORY_SECONDS + 0.5);
    expect(h.game.screen).toBe('results');
    const rain = h.bursts.slice(before);
    expect(rain).toHaveLength(VICTORY_RAIN_BURSTS);
    for (const burst of rain) expect(burst[1]!).toBeGreaterThan(h.warden.head.y);
  });

  it('the player stands still while the banner shows', () => {
    const h = makeTower();
    for (let i = 0; i < ZONES[3].quota; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    expect(h.game.screen).toBe('victory');
    const moved = h.playerDts.length;
    h.game.frame(0.05);
    expect(h.playerDts).toHaveLength(moved);
  });

  it('Play again resets the warden and the banner and starts in Zone 1', () => {
    const h = makeTower();
    for (let i = 0; i < ZONES[3].quota; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    runFor(h.game, VICTORY_SECONDS);
    expect(h.game.screen).toBe('results');
    const resets = h.warden.resets;
    const bannerResets = h.banner.resets;
    h.game.playAgain();
    expect(h.warden.resets).toBe(resets + 1);
    expect(h.banner.resets).toBe(bannerResets + 1);
    expect(h.game.progress).toMatchObject({ zoneIndex: 0, correctInZone: 0, levelComplete: false });
    h.game.frame(0.016);
    expect(h.hud.boss).toBeNull();
  });

  it('every answer of the fight is in the session log for the report, wrong ones included (12.10)', () => {
    const h = makeTower();
    wrongAndDismiss(h);
    for (let i = 0; i < ZONES[3].quota; i++) {
      click(h.game);
      runFor(h.game, 0.6);
    }
    runFor(h.game, VICTORY_SECONDS);
    const report = h.game.learningReport();
    expect(report.answered).toBe(ZONES[3].quota + 1);
    expect(report.answered).toBe(h.game.host.state.log.length);
  });

  it('a candle that goes out in the fight relights and keeps the phase', () => {
    const h = makeTower();
    click(h.game);
    runFor(h.game, 0.6);
    h.game.setWax(0);
    runFor(h.game, DIM_SECONDS + 0.5);
    expect(h.hud.wax).toBe(RELIGHT_WAX);
    expect(h.game.progress).toMatchObject({ zoneIndex: 3, correctInZone: 1 });
    expect(h.game.screen).toBe('playing');
  });
});

/** Records every `timeOfDay.set` and `lamps.setLit` of a game. */
function fakeDawnViews() {
  const values: number[] = [];
  const lampCalls: [number, boolean][] = [];
  const timeOfDay: GameTimeOfDay = {
    set: (value) => {
      values.push(value);
    },
  };
  const lamps: GameLamps = {
    setLit: (mask, instant) => {
      lampCalls.push([mask, instant]);
    },
  };
  return { values, lampCalls, timeOfDay, lamps };
}

describe('Game dawn and street lamps', () => {
  it('starts a run at night with every lamp unlit (26.1)', () => {
    const { values, lampCalls, timeOfDay, lamps } = fakeDawnViews();
    makeAnswering({ timeOfDay, lamps });
    expect(values).toEqual([0]);
    expect(lampCalls).toEqual([[0, true]]);
  });

  it('every answer that counts moves the sky 0.1 closer over one second, and a wrong answer changes nothing (26.2, 26.4, 26.7)', () => {
    const { values, timeOfDay, lamps } = fakeDawnViews();
    const h = makeAnswering({ timeOfDay, lamps });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    // Nothing yet: the blend has not run a frame.
    expect(values).toEqual([0]);
    runFor(h.game, 0.3);
    expect(values.at(-1)).toBeGreaterThan(0);
    expect(values.at(-1)).toBeLessThan(0.1);
    runFor(h.game, 0.9);
    expect(values.at(-1)).toBe(0.1);

    // A wrong answer, its card and the next question leave the sky where it is.
    const before = values.length;
    h.weapon.hit = wrongOption(h.game);
    click(h.game);
    runFor(h.game, 1.6);
    key(h.game, 'Space', ' ');
    runFor(h.game, 1);
    expect(h.game.progress.quotaAnswers).toBe(1);
    expect(values).toHaveLength(before);
    expect(values.at(-1)).toBe(0.1);
  });

  it('completing a zone lights its lamps once, and the next zone starts at its start value (26.5, 26.11)', () => {
    const { values, lampCalls, timeOfDay, lamps } = fakeDawnViews();
    const h = makeAnswering({ timeOfDay, lamps });
    answerRightAndBurst(h);
    expect(lampCalls).toEqual([[0, true]]);
    answerRightAndBurst(h);
    expect(h.game.screen).toBe('zoneTransition');
    // Zone 1 is bit 0, lit with a blend (not instant).
    expect(lampCalls).toEqual([
      [0, true],
      [1, false],
    ]);
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(h.game.progress.zoneIndex).toBe(1);
    expect(values.at(-1)).toBe(ZONES[1].startTimeOfDay);
    expect(lampCalls).toHaveLength(2);
  });

  it('Restart level puts the night back and every lamp out at once (26.8)', () => {
    const { values, lampCalls, timeOfDay, lamps } = fakeDawnViews();
    const h = makeAnswering({ timeOfDay, lamps });
    answerRightAndBurst(h);
    answerRightAndBurst(h);
    runUntil(h.game, () => h.game.screen === 'playing');
    expect(values.at(-1)).toBe(0.2);
    escape(h.game);
    h.game.requestRestart();
    h.game.confirmRestart();
    expect(values.at(-1)).toBe(0);
    expect(lampCalls.at(-1)).toEqual([0, true]);
    h.game.frame(0.1);
    expect(values.at(-1)).toBe(0);
  });

  it('the dev T scrub pauses the blend while held, and the blend goes on after it', () => {
    const { values, timeOfDay, lamps } = fakeDawnViews();
    const dev = { freeCamera: false, endFrame: () => undefined, scrubbing: false };
    const h = makeAnswering({ timeOfDay, lamps, dev });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    dev.scrubbing = true;
    runFor(h.game, 1.5);
    expect(values).toEqual([0]);
    dev.scrubbing = false;
    runFor(h.game, 1.1);
    expect(values.at(-1)).toBe(0.1);
  });

  it('a dev run that starts in the Bell Tower starts at 0.7 with the three earlier zones lit', () => {
    const { values, lampCalls, timeOfDay, lamps } = fakeDawnViews();
    makeTower({ timeOfDay, lamps });
    expect(values.at(-1)).toBeCloseTo(0.7, 12);
    expect(lampCalls.at(-1)).toEqual([0b0111, true]);
  });

  it('the third boss phase lights the Bell Tower lamps and takes the sky from 0.9 to sunrise over 3 seconds (26.6, 26.12)', () => {
    const { values, lampCalls, timeOfDay, lamps } = fakeDawnViews();
    const h = makeTower({ timeOfDay, lamps });
    click(h.game);
    runFor(h.game, 0.6);
    click(h.game);
    runFor(h.game, 1.2);
    expect(values.at(-1)).toBeCloseTo(0.9, 6);
    // The warden's defeat has not happened yet: the Bell Tower's lamps are still unlit.
    expect(lampCalls.at(-1)).toEqual([0b0111, true]);
    click(h.game);
    runFor(h.game, 0.6);
    expect(h.game.screen).toBe('victory');
    expect(lampCalls.at(-1)).toEqual([0b1111, false]);
    // The last step is slower than the others: 3 seconds, so it is not done after 2.
    runFor(h.game, 2);
    expect(values.at(-1)).toBeLessThan(1);
    expect(values.at(-1)).toBeGreaterThan(0.9);
    runFor(h.game, 1.2);
    expect(values.at(-1)).toBe(1);
  });

  it('the sky stands still under the pause menu', () => {
    const { values, timeOfDay, lamps } = fakeDawnViews();
    const h = makeAnswering({ timeOfDay, lamps });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    escape(h.game);
    runFor(h.game, 2);
    expect(values).toEqual([0]);
  });
});

/** Runs the clock in 0.1 s frames and returns every subtitle that showed, in order, without repeats of the same line in a row. */
function subtitlesOver(game: Game, hud: HudRecord, seconds: number): string[] {
  const shown: string[] = [];
  const frames = Math.round(seconds / 0.1);
  for (let i = 0; i < frames; i++) {
    game.frame(0.1);
    const line = hud.subtitle;
    if (line && shown[shown.length - 1] !== line) shown.push(line);
  }
  return shown;
}

describe('Game narrator lines (requirement 25)', () => {
  it('a right answer shows a correct line in the subtitle bar', () => {
    const { game, weapon, hud } = makeAnswering();
    weapon.hit = rightOption(game);
    click(game);
    game.frame(0.1);
    expect(NARRATOR_LINES.correct).toContain(hud.subtitle);
  });

  it('a wrong answer shows the roast first, then the explanation, while the card keeps the teaching', () => {
    const { game, weapon, hud, seen } = makeAnswering();
    const question = game.host.state.current?.question;
    weapon.hit = wrongOption(game);
    click(game);
    expect(game.screen).toBe('explanation');
    const shown = subtitlesOver(game, hud, 40);
    expect(NARRATOR_LINES.wrong).toContain(shown[0]);
    expect(shown[shown.length - 1]).toBe(question?.explanation);
    // The card has the teaching; the roast is not in it.
    expect(seen.cardContent?.feedback).toBeTruthy();
    expect(JSON.stringify(seen.cardContent)).not.toContain(shown[0] ?? 'no roast');
  });

  it('the subtitle band moves up while the explanation card is open and comes back when it is dismissed', () => {
    const { game, weapon, hud } = makeAnswering();
    game.frame(0.1);
    expect(hud.raised).toBe(false);

    weapon.hit = wrongOption(game);
    click(game);
    game.frame(0.1);
    expect(game.screen).toBe('explanation');
    expect(hud.raised).toBe(true);

    // Still raised once the lock is over and until a key dismisses the card.
    for (let i = 0; i < 20; i++) game.frame(0.1);
    expect(hud.raised).toBe(true);
    key(game, 'Space', ' ');
    expect(game.screen).toBe('playing');
    game.frame(0.1);
    expect(hud.raised).toBe(false);
  });

  it('a streak of 3 adds a streak line after the correct line, until the next question appears and clears the bar', () => {
    const { game, hud } = makePlaying();
    game.host.answer(rightOption(game), ZONES[0].types);
    game.host.answer(rightOption(game), ZONES[0].types);
    // The third answer goes through the game, so the narrator hears about it.
    game.submitAnswer(rightOption(game));
    expect(game.host.state.streak).toBe(3);
    // The correct line shows during the burst. The next question comes after 0.6 s and clears every old line.
    const shown = subtitlesOver(game, hud, 0.5);
    expect(NARRATOR_LINES.correct).toContain(shown[0]);
    runFor(game, 0.3);
    expect(subtitlesOver(game, hud, 20)).toEqual([]);
  });

  it('the Bell Tower start says a boss line, and a broken phase says another that shows over the next phase', () => {
    const h = makeTower();
    h.game.frame(0.1);
    expect(NARRATOR_LINES.boss).toContain(h.hud.subtitle);
    click(h.game);
    // The start line is still showing during the burst; the next phase's question then clears it and shows the new boss line.
    runFor(h.game, 0.7);
    expect(NARRATOR_LINES.boss).toContain(h.hud.subtitle);
    const later = subtitlesOver(h.game, h.hud, 40);
    expect(later.every((line) => !NARRATOR_LINES.correct.includes(line))).toBe(true);
  });

  it('the results open with a finish line, and the subtitle clock keeps running there', () => {
    const { game, hud } = makePlaying();
    game.finishLevel();
    expect(game.screen).toBe('results');
    game.frame(0.1);
    expect(NARRATOR_LINES.finish).toContain(hud.subtitle);
  });
});

describe('Game subtitles switch and radio (requirements 25.8, 25.14)', () => {
  it('shows the subtitle and pulses the radio while a line shows, and stills it when the line ends', () => {
    const { game, weapon, hud } = makeAnswering();
    expect(DEFAULT_SETTINGS.subtitles).toBe(true);
    weapon.hit = rightOption(game);
    click(game);
    game.frame(0.1);
    expect(NARRATOR_LINES.correct).toContain(hud.subtitle);
    expect(hud.radio).toBe(true);
    for (let i = 0; i < 100; i++) game.frame(0.1);
    expect(hud.subtitle).toBeNull();
    expect(hud.radio).toBe(false);
  });

  it('with the switch off the bar stays empty, the radio still pulses, and the switch is live', () => {
    const { game, weapon, hud } = makeAnswering({ settings: { ...DEFAULT_SETTINGS, subtitles: false } });
    weapon.hit = rightOption(game);
    click(game);
    game.frame(0.1);
    expect(hud.subtitle).toBeNull();
    expect(hud.radio).toBe(true);
    game.changeSettings({ ...DEFAULT_SETTINGS, subtitles: true });
    game.frame(0.1);
    expect(NARRATOR_LINES.correct).toContain(hud.subtitle);
  });
});

/** A fake sound output that records every cue in order. */
function recordAudio() {
  const played: SoundCue[] = [];
  return { audio: { play: (cue: SoundCue) => void played.push(cue) }, played };
}

describe('Game sound cues (requirement 24.5)', () => {
  it('a shot that hits nothing plays only the shot', () => {
    const { audio, played } = recordAudio();
    const { game, weapon } = makeAnswering({ audio });
    weapon.hit = -1;
    click(game);
    expect(played).toEqual(['shoot']);
  });

  it('a shot on a skeleton plays the shot and the hit', () => {
    const { audio, played } = recordAudio();
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons, audio });
    seen.target = true;
    h.game.frame(0.016);
    h.weapon.hit = h.game.targets.count - 1;
    click(h.game);
    expect(played).toEqual(['shoot', 'hit']);
  });

  it('a correct answer plays the shot and the correct cue, with no bone sound when nothing collapsed', () => {
    const { audio, played } = recordAudio();
    const { skeletons } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons, audio });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    expect(played).toEqual(['shoot', 'correct']);
  });

  it('a correct answer that collapses skeletons also plays the bone collapse', () => {
    const { audio, played } = recordAudio();
    const { skeletons, seen } = fakeSkeletons();
    seen.collapseResult = 2;
    const h = makeAnswering({ dev: IN_MARKET, skeletons, audio });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    expect(played).toEqual(['shoot', 'correct', 'boneCollapse']);
  });

  it('a wrong answer plays the wrong cue, and the wax loss only where it costs wax (none in Zone 1)', () => {
    const zone1 = recordAudio();
    const first = makeAnswering({ audio: zone1.audio });
    first.weapon.hit = wrongOption(first.game);
    click(first.game);
    expect(zone1.played).toEqual(['shoot', 'wrong']);

    const market = recordAudio();
    const second = makeAnswering({ dev: IN_MARKET, audio: market.audio });
    second.weapon.hit = wrongOption(second.game);
    click(second.game);
    expect(market.played).toEqual(['shoot', 'wrong', 'waxLoss']);
  });

  it('a skeleton touch plays the wax loss, and nothing plays while paused', () => {
    const { audio, played } = recordAudio();
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons, audio });
    seen.touching = 1;
    h.game.frame(0.05);
    expect(played).toEqual(['waxLoss']);
    escape(h.game);
    h.game.frame(0.05);
    expect(played).toEqual(['waxLoss']);
  });

  it('plays the relight when the candle comes back, once', () => {
    const { audio, played } = recordAudio();
    const h = makeAnswering({ audio });
    h.game.setWax(0);
    runFor(h.game, DIM_SECONDS + 0.5);
    expect(h.hud.wax).toBe(RELIGHT_WAX);
    expect(played.filter((cue) => cue === 'relight')).toEqual(['relight']);
    runFor(h.game, 2);
    expect(played.filter((cue) => cue === 'relight')).toHaveLength(1);
  });

  it('plays the zone complete jingle when the zone change starts, after the burst', () => {
    const { audio, played } = recordAudio();
    const h = makeAnswering({ audio });
    for (let i = 0; i < ZONES[0].quota; i++) {
      h.weapon.hit = rightOption(h.game);
      click(h.game);
      if (i < ZONES[0].quota - 1) runFor(h.game, 0.6);
    }
    expect(played).not.toContain('zoneComplete');
    runFor(h.game, 0.6);
    expect(played.filter((cue) => cue === 'zoneComplete')).toEqual(['zoneComplete']);
    expect(played.filter((cue) => cue === 'correct')).toHaveLength(ZONES[0].quota);
  });

  it('cracks the boss shell on each correct phase, then plays the victory after the last burst', () => {
    const { audio, played } = recordAudio();
    const h = makeTower({ audio });
    for (let i = 0; i < ZONES[3].quota; i++) {
      click(h.game);
      expect(played.filter((cue) => cue === 'bossCrack')).toHaveLength(i + 1);
      expect(played).not.toContain('victory');
      if (i < ZONES[3].quota - 1) runFor(h.game, 0.6);
    }
    runFor(h.game, 0.6);
    expect(played.filter((cue) => cue === 'victory')).toEqual(['victory']);
    runFor(h.game, VICTORY_SECONDS);
    expect(played.filter((cue) => cue === 'victory')).toHaveLength(1);
  });

  it('a wrong answer in the Bell Tower plays no boss crack', () => {
    const { audio, played } = recordAudio();
    const h = makeTower({ audio });
    h.answer.next = 'wrong';
    click(h.game);
    expect(played).not.toContain('bossCrack');
    expect(played).toContain('wrong');
  });

  it('plays nothing and breaks nothing without an audio output', () => {
    const h = makeAnswering();
    h.weapon.hit = rightOption(h.game);
    expect(() => click(h.game)).not.toThrow();
  });
});

describe('Game radio crackle under the subtitles (requirement 25.12)', () => {
  function crackleAudio() {
    const state = { lines: 0 };
    return { audio: { play: () => undefined, narratorLine: () => void state.lines++ }, state };
  }

  it('crackles once for each subtitle line that starts to show, and not between lines', () => {
    const { audio, state } = crackleAudio();
    const h = makeAnswering({ audio });
    expect(state.lines).toBe(0);
    h.weapon.hit = wrongOption(h.game);
    click(h.game);
    // A wrong answer queues several lines (roast, reason, explanation).
    const shown = subtitlesOver(h.game, h.hud, 40);
    expect(shown.length).toBeGreaterThanOrEqual(2);
    expect(state.lines).toBe(shown.length);
    // Nothing is queued any more, so more time adds no crackle.
    runFor(h.game, 10);
    expect(state.lines).toBe(shown.length);
  });

  it('crackles with the subtitle switch off too, and does not crackle while paused', () => {
    const { audio, state } = crackleAudio();
    const h = makeAnswering({ audio, settings: { ...DEFAULT_SETTINGS, subtitles: false } });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    escape(h.game);
    runFor(h.game, 3);
    expect(state.lines).toBe(0);
    // The pointer lock coming back resumes play.
    h.game.onLockChange(true);
    expect(h.game.screen).toBe('playing');
    h.game.frame(0.1);
    expect(h.hud.radio).toBe(true);
    expect(state.lines).toBe(1);
  });

  it('works with an audio output that has no narrator line method', () => {
    const { audio } = recordAudio();
    const h = makeAnswering({ audio });
    h.weapon.hit = rightOption(h.game);
    click(h.game);
    expect(() => runFor(h.game, 3)).not.toThrow();
  });
});

/** A fake hit flash that records every call as `[kind, ref, on]`. */
function recordFlash() {
  const calls: [number, number, boolean][] = [];
  return { hitFlash: { set: (kind: number, ref: number, on: boolean) => void calls.push([kind, ref, on]) }, calls };
}

describe('Game hit feedback (requirements 24.1, 24.8)', () => {
  it('flashes the shot wisp white for 0.1 s and shows the hit marker for 0.15 s, in real time', () => {
    const { hitFlash, calls } = recordFlash();
    const { game, weapon, hud } = makeAnswering({ hitFlash });
    const right = rightOption(game);
    weapon.hit = right;
    click(game);
    // The flash starts with the shot, after the answer was handled.
    expect(calls).toEqual([[TargetKind.Wisp, right, true]]);
    game.frame(0.04);
    game.frame(0.04);
    expect(calls).toHaveLength(1);
    expect(hud.hitMarker).toBe(true);
    // 0.12 s: the flash is over and the wisp goes back to its color; the marker still shows.
    game.frame(0.04);
    expect(calls).toEqual([
      [TargetKind.Wisp, right, true],
      [TargetKind.Wisp, right, false],
    ]);
    expect(hud.hitMarker).toBe(true);
    // 0.16 s: the marker is gone too, and the flash was ended only once.
    game.frame(0.04);
    expect(hud.hitMarker).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it('a wrong answer flashes the wisp white too, and the slow motion behind the card does not stretch it', () => {
    const { hitFlash, calls } = recordFlash();
    const { game, weapon } = makeAnswering({ hitFlash });
    const wrong = wrongOption(game);
    weapon.hit = wrong;
    click(game);
    expect(game.screen).toBe('explanation');
    expect(calls).toEqual([[TargetKind.Wisp, wrong, true]]);
    game.frame(0.06);
    game.frame(0.06);
    expect(calls[1]).toEqual([TargetKind.Wisp, wrong, false]);
  });

  it('a shot that hits nothing shows no marker and no flash', () => {
    const { hitFlash, calls } = recordFlash();
    const { game, weapon, hud } = makeAnswering({ hitFlash });
    weapon.hit = -1;
    click(game);
    game.frame(0.04);
    expect(calls).toEqual([]);
    expect(hud.hitMarker).toBe(false);
  });

  it('a shot that hits a skeleton shows the marker, and has no instance color to flash', () => {
    const { hitFlash, calls } = recordFlash();
    const { skeletons, seen } = fakeSkeletons();
    const h = makeAnswering({ dev: IN_MARKET, skeletons, hitFlash });
    seen.target = true;
    h.game.frame(0.016);
    h.weapon.hit = h.game.targets.count - 1;
    click(h.game);
    h.game.frame(0.04);
    expect(h.hud.hitMarker).toBe(true);
    expect(calls).toEqual([]);
  });

  it('puts a flashing target back and clears the marker when a new run starts', () => {
    const { hitFlash, calls } = recordFlash();
    const { game, weapon, hud } = makeAnswering({ hitFlash });
    const right = rightOption(game);
    weapon.hit = right;
    click(game);
    game.frame(0.02);
    expect(hud.hitMarker).toBe(true);
    game.startRun(9);
    expect(calls.at(-1)).toEqual([TargetKind.Wisp, right, false]);
    game.frame(0.016);
    expect(hud.hitMarker).toBe(false);
  });

  it('stands still while paused: the flash and the marker do not run out behind the menu', () => {
    const { hitFlash, calls } = recordFlash();
    const { game, weapon } = makeAnswering({ hitFlash });
    weapon.hit = rightOption(game);
    click(game);
    escape(game);
    for (let i = 0; i < 5; i++) game.frame(0.1);
    expect(calls).toHaveLength(1);
  });

  it('works without a hit flash view (tests without a scene)', () => {
    const { game, weapon, hud } = makeAnswering();
    weapon.hit = rightOption(game);
    click(game);
    game.frame(0.04);
    expect(hud.hitMarker).toBe(true);
  });

  it('flashes the candle bar for 0.4 s when wax is lost', () => {
    const { game, hud } = makePlaying();
    game.frame(0.016);
    expect(hud.waxFlash).toBe(false);
    game.setWax(80);
    game.frame(0.1);
    expect(hud.waxFlash).toBe(true);
    game.frame(0.1);
    game.frame(0.1);
    expect(hud.waxFlash).toBe(true);
    game.frame(0.1);
    game.frame(0.1);
    expect(hud.waxFlash).toBe(false);
  });

  it('a wrong answer that costs wax flashes the candle bar, and one that costs none does not', () => {
    const market = makeAnswering({ dev: IN_MARKET });
    market.weapon.hit = wrongOption(market.game);
    click(market.game);
    market.game.frame(0.016);
    expect(market.hud.wax).toBeLessThan(MAX_WAX);
    expect(market.hud.waxFlash).toBe(true);

    const yard = makeAnswering();
    yard.weapon.hit = wrongOption(yard.game);
    click(yard.game);
    yard.game.frame(0.016);
    expect(yard.hud.wax).toBe(MAX_WAX);
    expect(yard.hud.waxFlash).toBe(false);
  });
});

// Requirement 27.5: Relaxed_Mode never reaches the kit session, so scoring, difficulty and the report are unchanged,
// and the Explanation_Card with its Dismiss_Lock still shows for every wrong answer.
describe('Game relaxed mode and the kit session (requirement 27.5)', () => {
  const RELAXED: Settings = { ...DEFAULT_SETTINGS, relaxed: true };

  /** Removes block and line comments, so a doc comment may mention a word the code must not use. */
  function stripComments(text: string): string {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  }

  /** What one scripted run leaves behind. */
  interface RunResult {
    state: SessionState;
    report: LearningReport;
    /** The question on screen before each answer, with a `*` for a comeback. */
    asked: string[];
    /** The candle wax the HUD showed one frame after each answer. */
    waxes: number[];
    wrongs: number;
    cardsShown: number;
    answered: number;
  }

  /**
   * Runs frames until the question that follows the last answer is on screen. A wrong answer's card is first
   * probed (a press inside the 1.5 s lock changes nothing) and then dismissed after the lock. Returns false when
   * the level ended instead.
   */
  function advance(h: ReturnType<typeof makeAnswering>, presentedBefore: number): boolean {
    const { game, seen } = h;
    for (let i = 0; i < 400; i++) {
      if (game.screen === 'explanation') {
        for (let f = 0; f < 16; f++) game.frame(0.1);
        expect(seen.cardReady).toBe(true);
        key(game, 'Space', ' ');
        continue;
      }
      if (seen.presented > presentedBefore && game.screen === 'playing') return true;
      if (game.screen !== 'playing' && game.screen !== 'zoneTransition') return false;
      game.frame(0.1);
    }
    return false;
  }

  /** Plays `script` (true is a right answer, false a wrong one) through the Game, starting in level zone `startZone`. */
  function playScript(settings: Settings, startZone: number, seed: number, script: readonly boolean[]): RunResult {
    const h = makeAnswering({
      settings,
      newSeed: () => seed,
      dev: { freeCamera: false, endFrame: () => undefined, startZone },
    });
    const { game, hud, seen } = h;
    const asked: string[] = [];
    const waxes: number[] = [];
    let wrongs = 0;
    let answered = 0;
    for (const correct of script) {
      const current = game.host.state.current;
      if (current === null || game.screen !== 'playing') break;
      asked.push(current.question.id + (current.comeback ? '*' : ''));
      const logBefore = game.host.state.log.length;
      const presentedBefore = seen.presented;
      game.submitAnswer(correct ? rightResponse(game) : wrongResponse(game));
      expect(game.host.state.log).toHaveLength(logBefore + 1);
      answered += 1;
      if (!correct) {
        wrongs += 1;
        // The card shows at once, and a press inside the lock changes nothing, in either mode.
        expect(game.screen).toBe('explanation');
        expect(seen.card).toHaveLength(wrongs);
        game.frame(0.05);
        expect(seen.cardReady).toBe(false);
        key(game, 'Space', ' ');
        game.frame(0.05);
        key(game, 'KeyA', 'a');
        expect(game.screen).toBe('explanation');
        expect(seen.cardReady).toBe(false);
      }
      game.frame(0.016);
      waxes.push(hud.wax ?? Number.NaN);
      if (!advance(h, presentedBefore)) break;
    }
    return {
      state: game.host.state,
      report: game.learningReport(),
      asked,
      waxes,
      wrongs,
      cardsShown: seen.card.length,
      answered,
    };
  }

  it('the app code gives the kit no relaxed or settings value: SessionHost and the Game calls to the host', () => {
    const host = stripComments(readFileSync(new URL('./SessionHost.ts', import.meta.url), 'utf8'));
    expect(host).not.toMatch(/relaxed|settings|midnight/i);

    const game = stripComments(readFileSync(new URL('./Game.ts', import.meta.url), 'utf8'));
    const calls = [...game.matchAll(/this\.host\.(start|answer|resetStreak)\(([^)]*)\)/g)];
    expect(new Set(calls.map((call) => call[1]))).toEqual(new Set(['start', 'answer', 'resetStreak']));
    for (const call of calls) expect(call[2]).not.toMatch(/relaxed|settings|midnight/i);
    // The type filter of the next pick comes from the level progress and the answer only.
    const picks = game.split('\n').filter((line) => line.includes('typesForNextPick('));
    expect(picks.length).toBeGreaterThan(0);
    for (const line of picks) expect(line).not.toMatch(/relaxed|settings|midnight/i);

    // The kit has no field that could take the flag.
    const kitSession = stripComments(readFileSync(new URL('../../../../kit/src/engine/session.ts', import.meta.url), 'utf8'));
    expect(kitSession).not.toMatch(/relaxed|midnight/i);
  });

  it('plays a fixed mix of right and wrong answers in Zone 1 and Market Street with the same session state, log, questions and report', () => {
    const script = [true, false, false, true, true, false, true, true, false, true];
    for (const zone of [0, 1]) {
      const normal = playScript(DEFAULT_SETTINGS, zone, 4242, script);
      const relaxed = playScript(RELAXED, zone, 4242, script);
      expect(normal.answered).toBeGreaterThanOrEqual(6);
      expect(normal.wrongs).toBeGreaterThan(0);

      expect(relaxed.state.score).toBe(normal.state.score);
      expect(relaxed.state.streak).toBe(normal.state.streak);
      expect(relaxed.state.longestStreak).toBe(normal.state.longestStreak);
      expect(relaxed.state.difficulty).toEqual(normal.state.difficulty);
      expect(relaxed.state.log).toEqual(normal.state.log);
      expect(relaxed.asked).toEqual(normal.asked);
      expect(relaxed.report).toEqual(normal.report);
      expect(relaxed.state).toEqual(normal.state);
      expect(normal.state.score).toBeGreaterThan(0);

      // Every wrong answer showed the card in relaxed mode, and the candle never lost wax.
      expect(relaxed.cardsShown).toBe(relaxed.wrongs);
      expect(relaxed.waxes.every((wax) => wax === MAX_WAX)).toBe(true);
    }
  });

  it('a wrong answer costs wax in Market Street without relaxed mode and none with it, and the scoring is the same', () => {
    const normal = playScript(DEFAULT_SETTINGS, 1, 7, [false, true]);
    const relaxed = playScript(RELAXED, 1, 7, [false, true]);
    expect(normal.waxes[0]).toBeLessThan(MAX_WAX);
    expect(relaxed.waxes[0]).toBe(MAX_WAX);
    expect(relaxed.state).toEqual(normal.state);
    expect(relaxed.report).toEqual(normal.report);
  });

  it('shows the card with the lesson in relaxed mode, holds the 1.5 s dismiss lock, runs the world at normal speed and keeps the candle full', () => {
    const { game, weapon, seen, worldDts, hud } = makeAnswering({ settings: RELAXED, dev: IN_MARKET });
    const question = game.host.state.current?.question;
    if (question?.type !== 'multipleChoice') throw new Error('expected a multiple choice question');
    weapon.hit = wrongOption(game);
    click(game);

    expect(game.screen).toBe('explanation');
    expect(seen.card).toEqual(['show']);
    expect(seen.cardContent?.rightAnswer).toBe('Right answer: ' + question.options[question.correctIndex]);
    expect(seen.cardContent?.feedback.length).toBeGreaterThan(0);

    // The lock holds for 1.5 real seconds, whatever the world speed.
    key(game, 'Space', ' ');
    click(game);
    expect(game.screen).toBe('explanation');
    for (let i = 0; i < 14; i++) game.frame(0.1);
    expect(worldDts.at(-1)).toBeCloseTo(0.1, 9);
    expect(seen.cardReady).toBe(false);
    key(game, 'Space', ' ');
    expect(game.screen).toBe('explanation');

    game.frame(0.1);
    game.frame(0.1);
    expect(seen.cardReady).toBe(true);
    expect(hud.wax).toBe(MAX_WAX);
    key(game, 'Space', ' ');
    expect(game.screen).toBe('playing');
    expect(seen.cardHides).toBeGreaterThanOrEqual(1);
    game.frame(0.016);
    expect(hud.wax).toBe(MAX_WAX);
  });

  // Feature: hollowmere-gameplay, relaxed mode leaves the kit session alone
  // **Validates: Requirements 27.5**
  it('property: any answer script gives the same session, report and questions with and without relaxed mode', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(0, 1),
        fc.nat({ max: 0xffffffff }),
        fc.array(fc.boolean(), { minLength: 3, maxLength: 12 }),
        (zone, seed, script) => {
          const normal = playScript(DEFAULT_SETTINGS, zone, seed, script);
          const relaxed = playScript(RELAXED, zone, seed, script);
          expect(relaxed.answered).toBe(normal.answered);
          expect(relaxed.state.score).toBe(normal.state.score);
          expect(relaxed.state.streak).toBe(normal.state.streak);
          expect(relaxed.state.longestStreak).toBe(normal.state.longestStreak);
          expect(relaxed.state.difficulty).toEqual(normal.state.difficulty);
          expect(relaxed.state.log).toEqual(normal.state.log);
          expect(relaxed.asked).toEqual(normal.asked);
          expect(relaxed.report).toEqual(normal.report);
          expect(relaxed.state).toEqual(normal.state);
          // The card shows for every wrong answer in relaxed mode, and the candle stays full.
          expect(relaxed.cardsShown).toBe(relaxed.wrongs);
          expect(relaxed.waxes.every((wax) => wax === MAX_WAX)).toBe(true);
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('Game live voice and the subtitle at a new question', () => {
  /** A voice that records what it was asked to say, and how often it was stopped. */
  function recordVoice() {
    const said: { questionId: string; kind: string; position?: string }[] = [];
    const seen = { stops: 0 };
    return { voice: { say: (line: (typeof said)[number]) => void said.push(line), stop: () => void seen.stops++ }, said, seen };
  }
  const questionLines = <T extends { kind: string }>(said: T[]): T[] => said.filter((line) => line.kind === 'question');

  it('reads the first question with the first intro, naming ids only', () => {
    const { voice, said } = recordVoice();
    const { game } = makeAnswering({ voice });
    expect(said).toEqual([{ questionId: game.host.state.current?.question.id, kind: 'question', position: 'first' }]);
  });

  it('says the right answer line, then reads the next question with the next intro', () => {
    const { voice, said } = recordVoice();
    const { game, weapon } = makeAnswering({ voice });
    const first = game.host.state.current?.question.id;
    weapon.hit = rightOption(game);
    click(game);
    expect(said.at(-1)).toEqual({ questionId: first, kind: 'correct' });
    runFor(game, 1);
    const asked = questionLines(said);
    expect(asked.map((line) => line.position)).toEqual(['first', 'next']);
    expect(asked[1]?.questionId).toBe(game.host.state.current?.question.id);
  });

  it('says the wrong answer line when the card shows, and reads the next question when the card is dismissed', () => {
    const { voice, said } = recordVoice();
    const { game, weapon } = makeAnswering({ voice });
    const first = game.host.state.current?.question.id;
    weapon.hit = wrongOption(game);
    click(game);
    expect(said.at(-1)).toEqual({ questionId: first, kind: 'wrong' });
    expect(questionLines(said)).toHaveLength(1);
    runFor(game, 1.6);
    key(game, 'Space', ' ');
    expect(questionLines(said)).toHaveLength(2);
    expect(said.at(-1)?.position).toBe('next');
  });

  it('uses the final intro when the next right answer finishes the level', () => {
    const { voice, said } = recordVoice();
    const h = makeTower({ voice });
    click(h.game);
    runFor(h.game, 0.6);
    click(h.game);
    runFor(h.game, 0.6);
    expect(questionLines(said).map((line) => line.position)).toEqual(['first', 'next', 'final']);
  });

  it('starts "first" again in a new run, and stops the voice when a run starts', () => {
    const { voice, said, seen } = recordVoice();
    const { game, weapon } = makeAnswering({ voice });
    weapon.hit = rightOption(game);
    click(game);
    runFor(game, 1);
    const stops = seen.stops;
    game.startRun(9);
    expect(seen.stops).toBeGreaterThan(stops);
    expect(questionLines(said).at(-1)?.position).toBe('first');
  });

  it('works without a voice (tests and builds without one)', () => {
    const { game, weapon } = makeAnswering();
    weapon.hit = rightOption(game);
    expect(() => click(game)).not.toThrow();
  });

  it('clears the old subtitle when the next question appears, so it never shows over it', () => {
    const { game, weapon, hud } = makeAnswering();
    weapon.hit = rightOption(game);
    click(game);
    game.frame(0.1);
    expect(NARRATOR_LINES.correct).toContain(hud.subtitle);
    // The next question shows 0.6 s after the answer. The "correct" line would still have seconds left.
    runFor(game, 1);
    expect(hud.subtitle).toBeNull();
    expect(hud.radio).toBe(false);
  });

  it('clears a wrong answer roast when the card is dismissed, but keeps the comeback line of the new question', () => {
    const { game, weapon, hud } = makeAnswering();
    weapon.hit = wrongOption(game);
    click(game);
    game.frame(0.1);
    expect(hud.subtitle).not.toBeNull();
    runFor(game, 1.6);
    key(game, 'Space', ' ');
    game.frame(0.016);
    // Only a line said about the new question (a comeback) may show now, never the roast or the explanation.
    if (game.host.state.current?.comeback === true) expect(NARRATOR_LINES.comeback).toContain(hud.subtitle);
    else expect(hud.subtitle).toBeNull();
  });
});
