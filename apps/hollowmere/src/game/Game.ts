// The game orchestrator (design section 4). It owns the session host, the run progress, the screen
// state and the per frame rule structs, and it runs `frame` in the fixed order of the design "Frame loop".
// This is the skeleton: later tasks fill in the numbered stages (hitscan and answers, HUD, candle effects,
// skeletons, zone worlds, boss, dawn) without changing the order.
import {
  buildReport,
  checkAnswer,
  MAX_WAX,
  type AnswerResponse,
  type CurrentQuestion,
  type LearningReport,
  type Question,
  type QuestionPack,
  type QuestionType,
  type SessionLogEntry,
} from '@hlk/kit';
import type { GameVoice } from '../audio/Voice';
import type { DevTools } from '../debug/devTools';
import type { CryptOpening } from '../entities/CryptDoors';
import type { PlayerController } from '../entities/PlayerController';
import type { Renderer } from '../render/Renderer';
import * as blasterRules from '../rules/blaster';
import { applyResult, createCrypt, exitOpen, routeQuestion, type CryptState, type StationId } from '../rules/crypt';
import * as cardLockRules from '../rules/explanationLock';
import * as dawnRules from '../rules/dawn';
import {
  applyAnswer,
  enterNextZone,
  startRun as startRunProgress,
  startRunAt,
  typesForNextPick,
  type ProgressOutcome,
  type RunProgress,
} from '../rules/progress';
import { bossSegmentsLeft, crackStageOf, inBellTower } from '../rules/boss';
import { INITIAL_SCREEN, reduce, VICTORY_SECONDS, type ScreenEvent, type ScreenName, type ScreenState } from '../rules/screenFlow';
import type { Settings } from '../rules/settings';
import { simScale } from '../rules/timeScale';
import * as candleRules from '../rules/candle';
import * as enemyDirectorRules from '../rules/enemyDirector';
import * as hitFeedbackRules from '../rules/hitFeedback';
import { COLLAPSE_RADIUS } from '../rules/skeletonBrain';
import type { SoundCue } from '../rules/soundCues';
import { LEVEL_ZONES, TOTAL_QUOTA, ZONES, type ZoneId } from '../rules/zones';
import { createTargetSet, TargetKind, type TargetSet } from '../rules/hitscan';
import type { WispArea, WispPoint } from '../rules/wispPath';
import * as zoneTransitionRules from '../rules/zoneTransition';
import { buildCardContent, type CardContent } from '../ui/answerText';
import type { Hud } from '../ui/Hud';
import { ZONE_GOALS, ZONE_HINTS } from '../ui/hudModel';
import { InputRouter, type InputRouterHost } from './InputRouter';
import { Narrator } from './Narrator';
import type { PresentAnchor } from './QuestionPresenter';
import { SessionHost } from './SessionHost';
import { altarInLayoutFor, CRYPT_PRESENT_ANCHORS, presentAnchorFor, stationAnchorsFor } from './zoneAnchors';

/** A frame longer than this (a background tab, a breakpoint) counts as this long. */
export const MAX_FRAME_SECONDS = 0.1;

/** The zone whose world stands behind the title screen: the camera fly through follows Market Street. */
export const TITLE_ZONE: ZoneId = 'marketStreet';

/** Simulation seconds the burst of a correct answer plays before the next question shows (requirement 7.6). */
export const NEXT_QUESTION_DELAY = 0.6;

/** Candy bursts of the warden's defeat, and the drop between them in meters (requirement 16.9). */
export const VICTORY_BURSTS = 3;
export const VICTORY_BURST_STEP = 0.9;
/** Extra candy bursts while the banner shows, the real seconds between them and how high above the head they start. */
export const VICTORY_RAIN_BURSTS = 3;
export const VICTORY_RAIN_STEP = 1;
export const VICTORY_RAIN_LIFT = 1.5;

/** Views that animate with the world: sky, embers, lantern lights, the preview skeleton. */
export interface WorldViews {
  /** `simDt` is scaled by the screen (0 when paused). `elapsed` is real time and never stops. */
  update(simDt: number, elapsed: number): void;
}

/** The browser side of the game: the pointer lock, saved settings and where a run starts. Tests pass fakes. */
export interface GamePlatform {
  /** False when the browser has no pointer lock (keyboard aiming then covers it). */
  lockSupported(): boolean;
  /** Asks for the pointer lock from a click. Resolves true when it is locked, false when refused. Never rejects. */
  requestLock(): Promise<boolean>;
  /** Gives the mouse back to the menus. */
  releaseLock(): void;
  /** The settings changed: save them and apply the ones the views use (mouse sensitivity). */
  applySettings(settings: Settings): void;
  /**
   * A run starts: the sky is at night, and the player stands at the start of the first zone. With zone
   * worlds, `GameZones.activate` places the player right after this call. `timeOfDay` is given when the
   * run starts in a later zone on purpose (the dev `?zone=`): the start time of that zone. Without it, night.
   */
  placeAtStart(timeOfDay?: number): void;
}

/** The title screen backdrop: a camera that flies through the street. */
export interface TitleCamera {
  /** `seconds` is the time since the title opened. */
  update(seconds: number): void;
}

/**
 * The change only HUD setters `Game` writes every frame. Each setter returns early when its value
 * is the one it last wrote, so a frame with no change writes nothing and builds no strings.
 */
export type GameHud = Pick<
  Hud,
  | 'setOrders'
  | 'setQuestion'
  | 'setWax'
  | 'setStreak'
  | 'setScore'
  | 'setBoss'
  | 'setCrosshair'
  | 'setSubtitle'
  | 'setSubtitleRaised'
  | 'setRadio'
  | 'setDim'
> &
  /** The hit marker and the candle bar flash (SHOULD tier). Optional, so a HUD without them still works. */
  Partial<Pick<Hud, 'setHitMarker' | 'setWaxFlash'>> &
  /** The ability row hides in Relaxed_Mode (requirement 27.6). Optional, so a HUD without it still works. */
  Partial<Pick<Hud, 'setAbilitiesHidden'>>;

/**
 * The white hit flash of a shot target (requirement 24.1), as `Game` drives it. `kind` and `ref` are the `TargetSet`
 * fields of the target that was hit. The views write the white through their instance color; `main.ts` routes
 * a call to the view that owns the target. Runs on a shot and when the 0.1 s are over, never per frame.
 */
export interface GameHitFlash {
  set(kind: number, ref: number, on: boolean): void;
}

/** The Lantern Blaster viewmodel (`entities/Blaster.ts`). */
export interface GameWeapon {
  /** The viewmodel shows only while a run is on screen. */
  setVisible(visible: boolean): void;
  /** The recoil and chamber flare of one accepted shot. */
  recoil(): void;
  /** Follows the camera and plays the recoil. Real time. */
  update(realDt: number): void;
}

/** Where a shot goes (`game/CameraAim.ts`): the camera ray against the targets and the level colliders. */
export interface GameAim {
  /** Index into `targets` of the first target along the camera ray, or -1. A wall in front of it is a miss. */
  firstHit(targets: TargetSet): number;
  /** Index into `targets` of the Nth answer target from the left on screen (1 based), or -1. */
  nthFromLeft(targets: TargetSet, n: number): number;
}

/** The Answer Wisps (`entities/Wisps.ts`). The question presenter shows them; `Game` drives them every frame. */
export interface GameWisps {
  /** Drifts the wisps on simulation time and turns them to the camera. */
  update(simDt: number): void;
  /** Appends the wisp hit spheres to the target set. */
  writeTargets(targets: TargetSet): void;
  /** Removes every wisp. */
  hide(): void;
  /** The right wisp was shot: it is gone and the others fade. Writes where it was to `out`. False for no such wisp. */
  resolveCorrect(option: number, out: WispPoint): boolean;
  /** A wrong wisp was shot: it turns red and splits in two. Writes where it was to `out`. False for no such wisp. */
  resolveWrong(option: number, out: WispPoint): boolean;
}

/** The comic VFX pool (`entities/Vfx.ts`). */
export interface GameVfx {
  /** Light and candy at a point (a correct answer). */
  burstCorrect(x: number, y: number, z: number): void;
  /** A red flash and puffs at a point (a wrong answer). */
  puffWrong(x: number, y: number, z: number): void;
  /** Moves the sprites on simulation time. */
  update(simDt: number): void;
  /** Removes every sprite. */
  clear(): void;
}

/**
 * The skeleton pool (`entities/SkeletonPool.ts`). The rules (`rules/skeletonBrain.ts`, `rules/enemyDirector.ts`)
 * decide; the pool moves the actors through their capsules and reports. The player's position is the camera's,
 * which the pool reads itself.
 */
export interface GameSkeletons {
  /** Puts one skeleton into the zone at a spawn point out of view and 12 m or more away. False when none fits. */
  spawn(): boolean;
  /** Steps the brains and moves and animates the actors on simulation time. */
  update(simDt: number): void;
  /** Appends the sphere of every skeleton a shot can hit. */
  writeTargets(targets: TargetSet): void;
  /** A blaster shot hit the skeleton in pool slot `ref`: knockback and daze. */
  hit(ref: number): void;
  /** How many walking skeletons touch the player now and may hurt (their contact cooldown starts). */
  contact(): number;
  /** Collapses every skeleton within `radius` of the player. */
  collapseInRange(radius: number): number;
  /** Collapses every skeleton of the zone. */
  collapseAll(): void;
  /** Removes every skeleton and bone pile at once. */
  clearAll(): void;
}

/** The explanation card (`ui/ExplanationCard.ts`), in the HUD layer. */
export interface GameCard {
  show(content: CardContent): void;
  /** The dismiss lock is over (change only, so a per frame call is free). */
  setReady(ready: boolean): void;
  hide(): void;
}

/** The question presenter (`game/QuestionPresenter.ts`): the prompt, the Rematch tag and the mechanic view. */
export interface GamePresenter {
  /** A new run with this seed: clears what was shown. */
  begin(runSeed: number): void;
  /** Shows the current question (or clears for null) with the zone's anchor. */
  present(current: CurrentQuestion | null, anchor: PresentAnchor): void;
  /** Hides the question and its mechanic (back to the title). */
  clear(): void;
  /** The kit response a hit on target `kind` with reference `ref` gives, or null when the hit completes no answer. */
  onHit(kind: number, ref: number): AnswerResponse | null;
  /** The kit response a rune keypad key gives (the typed text on Enter, unchanged), or null while the answer is incomplete. */
  onKey(key: string): AnswerResponse | null;
  /** Puts the puzzle objects back to their start after a wrong answer (requirement 9.8). */
  resetPuzzle(): void;
  /** True while typed keys reach the rune altar (the altar is shown and no complete answer is waiting). */
  readonly typing: boolean;
  /** Steps the puzzle views (the lit rune, the flames, the chains) on simulation time. */
  update(simDt: number): void;
  /** Appends the hit spheres of the candle row or the spirit chains on screen to the target set. */
  writeTargets(targets: TargetSet): void;
  /** Writes the middle of the puzzle on screen to `out`, for the burst or puff. False for the wisps. */
  answerPoint(out: WispPoint): boolean;
}

/**
 * The zone worlds as `Game` uses them (`game/ZoneWorlds.ts`; `main.ts` adapts it). Without it, every zone
 * plays in the one world that is in the scene and a zone change swaps nothing.
 */
export interface GameZones {
  /** True when the zone has a world definition. A zone without one is skipped, never waited for. */
  has(zone: ZoneId): boolean;
  /** True once the zone is built and `activate` may run. */
  isBuilt(zone: ZoneId): boolean;
  /** Starts the build, or joins the one running. A failed build is not cached, so calling again retries it. */
  build(zone: ZoneId): Promise<unknown>;
  /** Swaps the built zone into the scene and puts the player at its spawn. */
  activate(zone: ZoneId): void;
  /** Where the zone's answer wisps drift, or undefined when it has no world. */
  wispArea(zone: ZoneId): WispArea | undefined;
  /**
   * The Crypt's doors, altar glow and exit (`entities/CryptDoors.ts`), or null while the Crypt is not built. They
   * belong to the built Crypt world, so they keep their state while another zone is in the scene.
   */
  cryptDoors?(): GameCryptDoors | null;
}

/** The sky and lights (`render/timeOfDay.ts`) as `Game` feeds them the dawn value. */
export interface GameTimeOfDay {
  /** Sets `timeOfDay` (0 night, 1 sunrise). Does nothing when the value is the one it holds. */
  set(value: number): void;
}

/** The street lamps of the zone worlds (`game/ZoneWorlds.ts`, `entities/StreetLamps.ts`) as `Game` drives them. */
export interface GameLamps {
  /**
   * The lamps of the zones whose bit is set in `mask` (bit `i` is `LEVEL_ZONES[i]`) are lit, the others unlit.
   * A lamp that changes blends over 1 s, or jumps at once with `instant`. Runs on events, never per frame.
   */
  setLit(mask: number, instant: boolean): void;
}

/** The openings of the Crypt as `Game` drives them. */
export interface GameCryptDoors {
  /** Starts opening a station or the exit (requirements 15.4, 15.6). */
  open(id: CryptOpening): void;
  /** Shuts everything at once (a new run). */
  closeAll(): void;
  /** Moves the opening doors on simulation time. */
  update(simDt: number): void;
}

/**
 * The Pumpkin Warden and his seeds (`entities/PumpkinWarden.ts`, `entities/Seeds.ts`) as `Game` drives them in the
 * Bell Tower. The warden's scroll prompt follows the question presenter, so it is not here.
 */
export interface GameBoss {
  /** Shows `stage` shell cracks, 0 to 3 (requirement 16.5). */
  setCrackStage(stage: number): void;
  /** A wrong answer: the warden winds up for 0.5 s and throws a volley of seeds (requirement 16.6). */
  startVolley(): void;
  /** How many seeds touch the player now. They are used up. */
  seedContact(): number;
  /** The third phase is broken: writes where the warden's head was to `out`, hides him and takes the seeds away. */
  defeat(out: WispPoint): void;
  /** Back to the start of the fight: no cracks, no volley, no seeds. */
  reset(): void;
  /**
   * Cancels a volley in progress and takes every seed away, keeping the shell cracks (requirement 27.2: switching
   * Relaxed_Mode on during the fight). Optional, so a boss fake without it still works.
   */
  calm?(): void;
}

/** The "VICTORY!" banner (`ui/VictoryView.ts`), in the HUD layer. */
export interface GameVictoryView {
  show(): void;
  /** Removes the banner at once (a new run). */
  reset(): void;
}

/** The banner and fade (`ui/ZoneTransitionView.ts`), in the HUD layer. */
export interface GameTransitionView {
  /** The banner shows "Zone complete" and the name of the next zone. */
  show(nextZoneName: string): void;
  /** Follows the timeline. Called on a phase change only. */
  setPhase(phase: zoneTransitionRules.TransitionPhase): void;
  /** Removes the banner and the black at once. */
  reset(): void;
}

/** The sound output (`AudioBus`): plays one cue. Silent until the player's first click or key press. */
export interface GameAudio {
  play(cue: SoundCue): void;
  /** A narrator subtitle line starts to show: the radio crackle plays when no Licensed_Voice is in use. */
  narratorLine?(): void;
}

export interface GameContext {
  /** A pack that passed `validatePack`. */
  readonly pack: QuestionPack;
  readonly hud: GameHud;
  readonly player: Pick<PlayerController, 'update' | 'setTurnInput'>;
  readonly weapon: GameWeapon;
  readonly aim: GameAim;
  /** The Answer Wisps. Optional, so tests without a scene can leave them out. */
  readonly wisps?: GameWisps;
  /**
   * The question presenter. When set, it owns the HUD prompt and the Rematch tag (written when a
   * question is presented); without it, the frame's HUD sync writes them from the session.
   */
  readonly presenter?: GamePresenter;
  /** The comic VFX pool. Optional, so tests without a scene can leave it out. */
  readonly vfx?: GameVfx;
  /** The skeletons of Zones 2 to 4. Optional, so tests without a scene can leave them out. */
  readonly skeletons?: GameSkeletons;
  /** The explanation card. Optional, so tests without a DOM can leave it out. */
  readonly card?: GameCard;
  /** The zone worlds. Optional, so tests without a scene can leave them out. */
  readonly zones?: GameZones;
  /** The "Zone complete" banner and fade. Optional, so tests without a DOM can leave it out. */
  readonly transitionView?: GameTransitionView;
  /** The Pumpkin Warden and his seeds. Optional, so tests without a scene can leave them out. */
  readonly boss?: GameBoss;
  /** The "VICTORY!" banner. Optional, so tests without a DOM can leave it out. */
  readonly victoryView?: GameVictoryView;
  /** The sky, fog and lights that follow the dawn value (SHOULD tier). Without it the sky is left alone. */
  readonly timeOfDay?: GameTimeOfDay;
  /** The street lamps of the zone worlds. Optional, so tests without a scene can leave them out. */
  readonly lamps?: GameLamps;
  /** The sound. Optional, so tests and builds without audio can leave it out. */
  readonly audio?: GameAudio;
  /** Mortimer's live voice: the question, a right answer and a wrong answer. Optional, so tests and builds without it stay silent. */
  readonly voice?: GameVoice;
  /** The white hit flash of the shot target. Optional, so tests without a scene can leave it out. */
  readonly hitFlash?: GameHitFlash;
  readonly renderer: Pick<Renderer, 'render'>;
  readonly world: WorldViews;
  readonly titleCamera: TitleCamera;
  readonly platform: GamePlatform;
  /** A new run seed for every Play, restart and Play again. Production uses `randomSeed`. */
  readonly newSeed: () => number;
  readonly settings: Settings;
  /**
   * The dev tools, or null in production builds. `startZone` (`?zone=`) is the level index the first run
   * starts in; later runs start in the first zone that has a world.
   */
  readonly dev:
    | (Pick<DevTools, 'freeCamera' | 'endFrame'> & Partial<Pick<DevTools, 'startZone' | 'forceType' | 'scrubbing'>>)
    | null;
}

/** Screens with no run on screen: the title (and settings opened from it), loading, errors and results hide the blaster. */
function showsWeapon(state: ScreenState): boolean {
  switch (state.name) {
    case 'loading':
    case 'error':
    case 'title':
    case 'results':
      return false;
    case 'settings':
      return state.returnTo === 'paused';
    default:
      return true;
  }
}

/**
 * Screens where the real time clocks of the candle dim and the subtitles run. They stop under the menus
 * (pause, confirmation, settings), the title and the results, so a pause never skips a dim or a line.
 * The zone fade counts: a dim that starts just before a zone ends is over by the time the next zone shows.
 */
function realClockRuns(name: ScreenName): boolean {
  return name === 'playing' || name === 'explanation' || name === 'onboarding' || name === 'victory' || name === 'zoneTransition';
}

/** The subtitle queue also runs on the results, where Mortimer's closing line shows (requirement 25.6). */
function subtitleClockRuns(name: ScreenName): boolean {
  return realClockRuns(name) || name === 'results';
}

/** Screens that need the mouse cursor: the pointer lock is released when one opens. */
function isMenuScreen(name: ScreenName): boolean {
  return name === 'title' || name === 'settings' || name === 'paused' || name === 'confirmRestart' || name === 'results';
}

export class Game {
  /** The only owner of the kit session (requirement 1.5). */
  readonly host = new SessionHost();
  readonly router: InputRouter;

  private readonly pack: QuestionPack;
  private readonly hud: GameHud;
  private readonly player: GameContext['player'];
  private readonly renderer: GameContext['renderer'];
  private readonly world: WorldViews;
  private readonly titleCamera: TitleCamera;
  private readonly platform: GamePlatform;
  private readonly newSeed: () => number;
  private settings: Settings;
  private readonly dev: GameContext['dev'];
  private readonly weapon: GameWeapon;
  private readonly aim: GameAim;
  private readonly wisps: GameWisps | null;
  private readonly presenter: GamePresenter | null;
  private readonly vfx: GameVfx | null;
  private readonly skeletons: GameSkeletons | null;
  private readonly card: GameCard | null;
  private readonly zones: GameZones | null;
  private readonly transitionView: GameTransitionView | null;
  private readonly boss: GameBoss | null;
  private readonly victoryView: GameVictoryView | null;
  private readonly timeOfDay: GameTimeOfDay | null;
  private readonly lamps: GameLamps | null;
  private readonly audio: GameAudio | null;
  private readonly voice: GameVoice | null;
  /** Questions shown in this run. The first one gets the "First question." intro. */
  private questionsShown = 0;
  private readonly hitFlash: GameHitFlash | null;
  /** The real time timers of the hit flash, the hit marker and the candle bar flash (requirements 24.1, 24.8). */
  private readonly feedback = hitFeedbackRules.createHitFeedback();
  /** The night to sunrise progression and the lit lamp bits of this run (design 3.12). */
  private readonly dawn = dawnRules.createDawn();
  /** The dawn value last given to `timeOfDay`, so a frame with no change calls nothing (and a dev scrub is not undone). */
  private appliedDawn = Number.NaN;
  /** Real seconds of the victory banner left. 0 outside the `victory` screen. */
  private victoryLeft = 0;
  /** Candy rain bursts still to drop, and the `victoryLeft` value at which the next one drops. */
  private victoryRainLeft = 0;
  private victoryRainAt = 0;

  /** The zone change timeline (real time). Idle outside the `zoneTransition` screen. */
  private readonly transition = zoneTransitionRules.createZoneTransition();
  /** The zone the transition swaps in, or null when it has no world (the swap is skipped). */
  private transitionTarget: ZoneId | null = null;
  /** The next zone failed to build twice: the swap is skipped so the run never hangs on black. */
  private transitionBuildFailed = false;
  /** The correct answer that met a zone quota is bursting: the zone change starts when the burst ends. */
  private zoneCompleteQueued = false;
  /** The correct answer that met the quota of the last zone is bursting: the results open when the burst ends. */
  private levelCompleteQueued = false;
  /** One present anchor per zone index, built from the zone world's wisp area. */
  private readonly worldAnchors: (PresentAnchor | undefined)[] = [];

  /** Which Crypt stations are open this run (design 3.6). All closed outside the Crypt and at the start of a run. */
  private crypt: CryptState = createCrypt();
  /** The Crypt station the question on screen was presented at, or null outside the Crypt. */
  private cryptStation: StationId | null = null;

  /** Where the last shot wisp was, for the burst. Written in place, so a shot allocates no point. */
  private readonly shotAt: WispPoint = { x: 0, y: 0, z: 0 };
  /** Simulation seconds until the next question shows after a correct answer. 0 when none is waiting. */
  private nextQuestionIn = 0;

  /**
   * Every shootable sphere of this frame (design 3.10). Views clear it and write their spheres in the
   * targets stage of `frame`; wisps, puzzle objects, skeletons and the boss come with later tasks.
   */
  readonly targets: TargetSet = createTargetSet();
  /** Accepted shots this run, and the target index the last one hit (-1 for a miss or a wall). */
  private shotCount = 0;
  private lastHit = -1;

  /** Called after every screen change, with the new and the old state. Menus and the HUD follow it. */
  onScreenChange: ((state: ScreenState, previous: ScreenState) => void) | null = null;

  private screenState: ScreenState = INITIAL_SCREEN;
  private titleClock = 0;
  private runProgress: RunProgress = startRunProgress();
  private readonly candle = candleRules.createCandle();
  /** When the next skeleton spawns, and how many are in the zone (requirement 10.1). */
  private readonly director = enemyDirectorRules.createDirector();
  /** Mortimer: the narrator generator and the subtitle queue. */
  private readonly narrator = new Narrator();
  /** The subtitle on screen, or null. Written in the frame when the queue changes. */
  private subtitleText: string | null = null;
  /** A subtitle line started and its radio crackle has not played yet. */
  private crackleDue = false;
  private cardLock = cardLockRules.createCardLock();
  private blaster = blasterRules.createBlaster();
  private elapsed = 0;
  private pointerLocked = false;
  /** The dev `?zone=` level index for the first run, or null once it was used (or without it). */
  private devStartZone: number | null = null;
  /**
   * The dev `?type=` as the preferred types of every pick, or null. It replaces the zone types so a
   * screenshot or a script can reach each mechanic; the kit still falls back to any type when none of that
   * type are left. Null in production builds (the dev tools are not loaded).
   */
  private readonly forcedTypes: readonly QuestionType[] | null;

  constructor(context: GameContext) {
    this.pack = context.pack;
    this.hud = context.hud;
    this.player = context.player;
    this.renderer = context.renderer;
    this.world = context.world;
    this.titleCamera = context.titleCamera;
    this.platform = context.platform;
    this.newSeed = context.newSeed;
    this.settings = context.settings;
    this.dev = context.dev;
    this.devStartZone = context.dev?.startZone ?? null;
    const forced = context.dev?.forceType ?? null;
    this.forcedTypes = forced === null ? null : [forced];
    this.weapon = context.weapon;
    this.aim = context.aim;
    this.wisps = context.wisps ?? null;
    this.presenter = context.presenter ?? null;
    this.vfx = context.vfx ?? null;
    this.skeletons = context.skeletons ?? null;
    this.card = context.card ?? null;
    this.zones = context.zones ?? null;
    this.transitionView = context.transitionView ?? null;
    this.boss = context.boss ?? null;
    this.victoryView = context.victoryView ?? null;
    this.timeOfDay = context.timeOfDay ?? null;
    this.lamps = context.lamps ?? null;
    this.audio = context.audio ?? null;
    this.voice = context.voice ?? null;
    this.hitFlash = context.hitFlash ?? null;

    const routerHost: InputRouterHost = {
      screen: () => this.screenState.name,
      pointerLocked: () => this.pointerLocked,
      // With a presenter, typing reaches the keypad exactly while the altar is on screen and open to input. During
      // the burst of a correct answer the session has already moved on, but the old mechanic is still shown.
      numericQuestion: () =>
        this.presenter !== null
          ? this.presenter.typing
          : this.host.started && this.host.state.current?.question.type === 'numeric',
      onFire: () => this.onFire(),
      onDigit: (n) => this.onDigit(n),
      onKeypad: (key) => this.onKeypad(key),
      onCardDismiss: () => this.onCardDismiss(),
      onPause: () => this.onPause(),
      onResume: () => this.onResume(),
    };
    this.router = new InputRouter(routerHost);
  }

  get screen(): ScreenName {
    return this.screenState.name;
  }

  get progress(): RunProgress {
    return this.runProgress;
  }

  get currentSettings(): Settings {
    return this.settings;
  }

  /** Which Crypt stations are open in this run. */
  get cryptState(): CryptState {
    return this.crypt;
  }

  /** The Crypt station the question on screen stands at, or null when it is not a Crypt question. */
  get routedStation(): StationId | null {
    return this.cryptStation;
  }

  /** Accepted shots since the run started. */
  get shots(): number {
    return this.shotCount;
  }

  /** The target index the last accepted shot hit, or -1 for a miss (nothing, or a wall in the way). */
  get lastShotTarget(): number {
    return this.lastHit;
  }

  /** Opens the game: the pack is ready and the title screen shows. */
  start(): void {
    this.titleClock = 0;
    this.dispatch({ type: 'packReady' });
  }

  /** The "Play" button (requirement 4.3): a new run in Zone 1, and the pointer lock if the browser gives it. */
  play(): void {
    if (this.screenState.name !== 'title') return;
    this.dispatch({ type: 'play', onboarding: false });
    this.beginRun();
  }

  /**
   * The "Resume" button (requirement 4.4). Asks for the pointer lock; the lock arriving resumes play
   * (`onLockChange`). Resolves false when the browser refuses the lock: the pause menu then stays and
   * tells the player to click again. Without pointer lock support it resumes at once, for keyboard play.
   */
  async resume(): Promise<boolean> {
    if (this.screenState.name !== 'paused') return true;
    if (!this.platform.lockSupported()) {
      this.onResume();
      return true;
    }
    return this.platform.requestLock();
  }

  openSettings(): void {
    this.dispatch({ type: 'openSettings' });
  }

  closeSettings(): void {
    this.dispatch({ type: 'closeSettings' });
  }

  /** "Restart level" in the pause menu: asks for confirmation first (requirement 4.5). */
  requestRestart(): void {
    this.dispatch({ type: 'restartLevel' });
  }

  /** "Keep playing" in the confirmation: back to the pause menu. */
  cancelRestart(): void {
    this.dispatch({ type: 'cancelRestart' });
  }

  /** "Restart" in the confirmation (requirement 4.6): a new session with a new seed, Zone 1, a full candle. */
  confirmRestart(): void {
    if (this.screenState.name !== 'confirmRestart') return;
    this.dispatch({ type: 'confirmRestart' });
    this.beginRun();
  }

  /**
   * Ends the level at once and opens the results (requirement 18.1): the question goes and the pointer lock is
   * released. The dev results script uses it; a played level goes through `beginVictory` instead and shows the
   * banner first. Only works while playing.
   */
  finishLevel(): void {
    if (this.screenState.name !== 'playing') return;
    this.clearLevelScene();
    this.vfx?.clear();
    this.dispatch({ type: 'bossDefeated' });
    // Entering the results releases the pointer lock (`dispatch`).
    this.dispatch({ type: 'victoryDone' });
  }

  /** The question, its wisps and every skeleton and bone pile go (requirements 10.12, 16.13). */
  private clearLevelScene(): void {
    if (this.presenter) this.presenter.clear();
    else this.wisps?.hide();
    this.stopEnemies();
  }

  /**
   * The third boss phase is broken and its burst is over (requirements 16.9, 10.12): the skeletons and their
   * bone piles go first, then the Pumpkin Warden bursts into candy where his head was and the "VICTORY!" banner
   * shows for `VICTORY_SECONDS`. The results follow in `stepVictory`. Runs on an event, so it may allocate.
   */
  private beginVictory(): void {
    if (this.screenState.name !== 'playing') return;
    this.clearLevelScene();
    const boss = this.boss;
    const vfx = this.vfx;
    if (boss !== null) {
      const at = this.shotAt;
      boss.defeat(at);
      if (vfx !== null) {
        // A tall burst down the length of the figure, so the whole warden turns into candy.
        for (let i = 0; i < VICTORY_BURSTS; i++) vfx.burstCorrect(at.x, at.y - i * VICTORY_BURST_STEP, at.z);
      }
    }
    // The warden is gone: the Bell Tower's street lamps light with the sunrise (requirement 26.12).
    this.lightZoneLamps(this.runProgress.zoneIndex);
    this.audio?.play('victory');
    this.dispatch({ type: 'bossDefeated' });
    this.victoryLeft = VICTORY_SECONDS;
    // More candy falls through the banner, one burst a second, so the sky stays full like the dawn concept.
    this.victoryRainLeft = boss !== null && vfx !== null ? VICTORY_RAIN_BURSTS : 0;
    this.victoryRainAt = VICTORY_SECONDS - VICTORY_RAIN_STEP;
    this.victoryView?.show();
  }

  /**
   * Counts the banner down in real time, drops a burst of candy every second, and opens the results when it is
   * over (requirement 16.10). Allocation free.
   */
  private stepVictory(realDt: number): void {
    this.victoryLeft -= realDt;
    if (this.victoryRainLeft > 0 && this.victoryLeft <= this.victoryRainAt && this.vfx !== null) {
      const at = this.shotAt;
      this.vfx.burstCorrect(at.x, at.y + VICTORY_RAIN_LIFT, at.z);
      this.victoryRainLeft -= 1;
      this.victoryRainAt -= VICTORY_RAIN_STEP;
    }
    if (this.victoryLeft > 0) return;
    this.victoryLeft = 0;
    // Entering the results releases the pointer lock (`dispatch`).
    this.dispatch({ type: 'victoryDone' });
  }

  /** "Play again" on the results (requirement 18.6): a new session with a new seed, Zone 1, and the pointer lock. */
  playAgain(): void {
    if (this.screenState.name !== 'results') return;
    this.dispatch({ type: 'playAgain' });
    this.beginRun();
  }

  /** The learning report of the run so far, from every answer in the session log (requirement 18.5). */
  learningReport(): LearningReport {
    return buildReport(this.host.state);
  }

  /** "Quit to title" in the pause menu. */
  quitToTitle(): void {
    if (this.screenState.name !== 'paused') return;
    this.titleClock = 0;
    // The title flies through the street: no question, wisps, sprites or card behind the menu.
    this.presenter?.clear();
    this.clearFeedback();
    this.stopEnemies();
    // The title flies through the street: swap it back in if the run was somewhere else.
    // The street behind the title is at night again, with its lamps unlit.
    this.startDawn(0);
    this.activateTitleWorld();
    this.dispatch({ type: 'quitToTitle' });
  }

  /** A settings change: kept for the frame loop, then saved and applied by the platform (requirement 4.7). */
  changeSettings(next: Settings): void {
    const relaxedSwitchedOn = next.relaxed && !this.settings.relaxed;
    this.settings = next;
    this.platform.applySettings(next);
    if (relaxedSwitchedOn && this.host.started) this.enterRelaxedMidRun();
  }

  /**
   * Relaxed_Mode was switched on during a run (requirements 27.2, 27.3, 27.7): the enemies of the zone go at once
   * (no skeleton or bone pile stays, the director takes no more), the warden's volley and seeds go, and a lit candle
   * is full. A candle that is out (waiting for the card, or dimming) finishes its relight as usual and is filled
   * back up when it relights. Later zones read `settings.relaxed` in `startEnemies`, so they stay empty.
   * Runs on an event, so it may allocate.
   */
  private enterRelaxedMidRun(): void {
    this.stopEnemies();
    this.boss?.calm?.();
    if (this.candle.phase === 'lit') this.candle.wax = MAX_WAX;
  }

  /** A new seed, a fresh run, the player at the start, and the pointer lock (called from a click). */
  private beginRun(): void {
    // The dev `?zone=` applies to the first run only, like `?seed=`.
    const zone = this.devStartZone ?? undefined;
    this.devStartZone = null;
    this.startRun(this.newSeed(), zone);
    void this.platform.requestLock();
  }

  /**
   * The start run flow (requirements 1.3, 4.6): a new session with a new seed, Zone 1 progress, a full
   * candle, and nothing left over from an earlier run. Used by Play, a confirmed restart and Play again.
   * `zoneIndex` (dev only) starts the run in that zone of `LEVEL_ZONES`, with the earlier quotas counted.
   */
  startRun(seed: number, zoneIndex?: number): void {
    // The run starts in the first zone that has a world: the Graveyard Gate.
    const chosen = zoneIndex !== undefined && LEVEL_ZONES[zoneIndex] !== undefined ? zoneIndex : null;
    const startIndex = chosen ?? this.startZoneIndex();
    this.platform.placeAtStart(chosen === null ? undefined : ZONES[chosen]?.startTimeOfDay);
    // Night (or the start of a dev `?zone=`), every lamp unlit, before the zone world goes into the scene (requirements 26.1, 26.8).
    this.startDawn(startIndex);
    this.activateZone(startIndex);
    const startZone = LEVEL_ZONES[startIndex] ?? ZONES[0];
    this.host.start(this.pack, seed, this.forcedTypes ?? startZone.types);
    this.runProgress = startRunAt(startIndex);
    // Every Crypt station starts closed (requirement 15.2), the doors of a Crypt built earlier included.
    this.crypt = createCrypt();
    this.cryptStation = null;
    this.zones?.cryptDoors?.()?.closeAll();
    // No cracks, volley, seeds or banner left from an earlier run.
    this.boss?.reset();
    this.victoryView?.reset();
    this.victoryLeft = 0;
    this.victoryRainLeft = 0;
    this.startEnemies();
    // Every zone starts with a full candle (requirement 11.1); the zone change calls this too.
    candleRules.resetForZone(this.candle);
    zoneTransitionRules.reset(this.transition);
    this.transitionView?.reset();
    this.transitionTarget = null;
    this.transitionBuildFailed = false;
    this.narrator.begin(seed);
    this.subtitleText = null;
    this.crackleDue = false;
    // A dev `?zone=` run that starts in the Bell Tower gets the same line as a played Zone 4 start.
    if (inBellTower(this.runProgress)) this.narrator.sayBoss();
    this.cardLock = cardLockRules.createCardLock();
    this.blaster = blasterRules.createBlaster();
    this.targets.count = 0;
    this.clearFeedback();
    this.wisps?.hide();
    this.shotCount = 0;
    this.lastHit = -1;
    // The first question of the run, with its wisps and the world parchment.
    this.questionsShown = 0;
    this.presenter?.begin(seed);
    this.presentCurrent();
    // The HUD shows the new run at once, before the next frame.
    this.syncHud();
  }

  /**
   * Puts the dawn back to the start of a run in `LEVEL_ZONES[zoneIndex]` (night and unlit lamps for the first zone,
   * the quotas of the earlier zones counted for a dev `?zone=`), and shows it at once. Runs on events.
   */
  private startDawn(zoneIndex: number): void {
    const progress = startRunAt(zoneIndex);
    dawnRules.startDawnAt(this.dawn, progress.quotaAnswers, progress.zoneIndex);
    this.lamps?.setLit(this.dawn.lampsLit, true);
    this.appliedDawn = Number.NaN;
    this.applyDawn();
  }

  /** Gives `timeOfDay` the dawn value when it changed since the last call. Allocation free. */
  private applyDawn(): void {
    const value = this.dawn.value;
    if (value === this.appliedDawn) return;
    this.appliedDawn = value;
    this.timeOfDay?.set(value);
  }

  /** A zone was completed: its street lamps light over 1 s and stay lit for the run (requirements 26.11, 26.13). Runs on events. */
  private lightZoneLamps(zoneIndex: number): void {
    dawnRules.onZoneComplete(this.dawn, zoneIndex);
    this.lamps?.setLit(this.dawn.lampsLit, false);
  }

  /**
   * Presents the session's current question at the current zone's anchor. Runs on events, not per frame.
   * In the Crypt the question goes to the routed station (requirement 15.3): the closed station of its own
   * type, else the first closed station along the path. It keeps the mechanic of its own type.
   */
  private presentCurrent(): void {
    const current = this.host.state.current;
    const zoneIndex = this.runProgress.zoneIndex;
    // A new question: no old subtitle stays over it (the lines about this question itself, comeback and boss, show),
    // and Mortimer reads it. The voice never waits: the clip loads while play goes on.
    this.narrator.clearForNewQuestion();
    this.subtitleText = null;
    this.crackleDue = false;
    if (current !== null) {
      this.voice?.say({ questionId: current.question.id, kind: 'question', position: this.questionPosition() });
      this.questionsShown += 1;
    }
    if (current !== null && ZONES[zoneIndex].id === 'crypt') {
      const station = routeQuestion(this.crypt, current.question.type);
      this.cryptStation = station;
      this.presenter?.present(current, CRYPT_PRESENT_ANCHORS[station]);
      return;
    }
    this.cryptStation = null;
    this.presenter?.present(current, this.anchorFor(zoneIndex));
  }

  /**
   * The intro of the question about to show: "first" for the first question of the run, "final" when the next right
   * answer finishes the level, "next" for all others.
   */
  private questionPosition(): 'first' | 'next' | 'final' {
    if (this.questionsShown === 0) return 'first';
    return this.runProgress.quotaAnswers >= TOTAL_QUOTA - 1 ? 'final' : 'next';
  }

  /** The present anchor of a zone: its world's wisp area when it has one, else the look test street's. */
  private anchorFor(zoneIndex: number): PresentAnchor {
    const rule = ZONES[zoneIndex];
    const area = rule === undefined ? undefined : this.zones?.wispArea(rule.id);
    if (rule === undefined || area === undefined) return presentAnchorFor(zoneIndex);
    const cached = this.worldAnchors[zoneIndex];
    if (cached !== undefined && cached.wispArea === area) return cached;
    // The other three mechanics stand at the zone's station anchors, so any question type can appear here.
    const anchor: PresentAnchor = {
      wispArea: area,
      wispMaxSpeed: rule.wispMaxSpeed,
      stations: stationAnchorsFor(rule.id),
      altarInLayout: altarInLayoutFor(rule.id),
    };
    this.worldAnchors[zoneIndex] = anchor;
    return anchor;
  }

  /** Index in `LEVEL_ZONES` of the first zone that has a world definition, or 0 without zone worlds. */
  private startZoneIndex(): number {
    const zones = this.zones;
    if (zones === null) return 0;
    const index = LEVEL_ZONES.findIndex((zone) => zones.has(zone.id));
    return index < 0 ? 0 : index;
  }

  /**
   * Puts the world behind the title in the scene: Market Street, whose street the title camera flies
   * through (requirement 4.2). Without that world built, the first zone with a world stands in.
   */
  private activateTitleWorld(): void {
    const zones = this.zones;
    if (zones !== null && zones.has(TITLE_ZONE) && zones.isBuilt(TITLE_ZONE)) zones.activate(TITLE_ZONE);
    else this.activateZone(this.startZoneIndex());
  }

  /** Swaps a built zone into the scene and puts the player at its spawn. A zone that is not built is left alone. */
  private activateZone(levelIndex: number): void {
    const zone = LEVEL_ZONES[levelIndex];
    if (zone !== undefined && this.zones?.isBuilt(zone.id)) this.zones.activate(zone.id);
  }

  /**
   * The zone quota was met and its burst is over (requirements 12.5, 12.6): the question and its wisps go,
   * the "Zone complete" banner shows, and the fade timeline starts. The next zone starts building now if
   * it is not built, so a slow zone holds on black instead of blocking the frame. The skeletons collapsed
   * when the quota was met and have been bone piles since the burst; they and their piles go now, before the
   * fade (requirement 10.12). Runs on an event, so it may allocate.
   */
  private beginZoneTransition(): void {
    this.stopEnemies();
    const next = LEVEL_ZONES[this.runProgress.zoneIndex + 1];
    const zones = this.zones;
    const target = next !== undefined && zones?.has(next.id) ? next.id : null;
    this.transitionTarget = target;
    this.transitionBuildFailed = false;
    if (target !== null && zones !== null && !zones.isBuilt(target)) this.buildTransitionTarget(zones, target);
    if (this.presenter) this.presenter.clear();
    else this.wisps?.hide();
    this.vfx?.clear();
    // The street lamps of the zone just completed light up while the banner shows (requirement 26.11).
    this.lightZoneLamps(this.runProgress.zoneIndex);
    this.audio?.play('zoneComplete');
    this.dispatch({ type: 'zoneComplete' });
    zoneTransitionRules.begin(this.transition);
    this.transitionView?.show(next?.name ?? '');
  }

  /** Builds the next zone, with one more try after a failure. Two failures skip the swap rather than hang. */
  private buildTransitionTarget(zones: GameZones, target: ZoneId): void {
    zones
      .build(target)
      .catch(() => zones.build(target))
      .then(
        () => undefined,
        () => {
          if (this.transitionTarget === target) this.transitionBuildFailed = true;
        },
      );
  }

  /** True when the swap can happen: no world to wait for, the zone is built, or its build failed. */
  private transitionReady(): boolean {
    const target = this.transitionTarget;
    if (target === null || this.zones === null) return true;
    return this.transitionBuildFailed || this.zones.isBuilt(target);
  }

  /**
   * Moves the zone change on in real time: banner, fade out, then (black) the swap, then fade in and the
   * next question. Allocation free.
   */
  private stepZoneTransition(realDt: number): void {
    const flags = zoneTransitionRules.step(this.transition, realDt, this.transitionReady());
    if (flags === zoneTransitionRules.TransitionStep.None) return;
    if (flags & zoneTransitionRules.TransitionStep.PhaseChanged) this.transitionView?.setPhase(this.transition.phase);
    if (flags & zoneTransitionRules.TransitionStep.Swap) this.swapZone();
    if (flags & zoneTransitionRules.TransitionStep.Done) this.finishZoneTransition();
  }

  /**
   * The screen is black: the next world goes into the scene and the player to its spawn, the candle is
   * full again (requirement 11.1), and the run enters the next zone. A zone without a world keeps the
   * world that is in the scene. Runs once per zone change.
   */
  private swapZone(): void {
    const target = this.transitionTarget;
    if (target !== null && this.zones?.isBuilt(target)) this.zones.activate(target);
    candleRules.resetForZone(this.candle);
    this.runProgress = enterNextZone(this.runProgress);
    this.startEnemies();
    // Zone 4 starts: the Pumpkin Warden line (requirement 25.5).
    if (inBellTower(this.runProgress)) this.narrator.sayBoss();
  }

  /** A zone begins: the director takes its skeleton cap (0 in Zone 1 and in relaxed mode) and starts its timer. */
  private startEnemies(): void {
    const zone = ZONES[this.runProgress.zoneIndex];
    enemyDirectorRules.startZone(this.director, zone, this.settings.relaxed);
  }

  /** A zone ends or the run stops: no more spawns, and every skeleton and bone pile is removed at once. */
  private stopEnemies(): void {
    this.director.cap = 0;
    this.director.alive = 0;
    this.skeletons?.clearAll();
  }

  /** The fade in is over: play on, and show the question the kit picked with the next zone's types. */
  private finishZoneTransition(): void {
    this.transitionTarget = null;
    this.dispatch({ type: 'transitionDone' });
    this.presentCurrent();
  }

  /**
   * Writes the HUD from the session (score, streak, current question), the candle and the zone
   * progress (requirements 1.5, 17.7). It passes primitives and fixed strings straight to the change
   * only setters, so it allocates nothing and builds no strings (requirement 19.4). Before the first
   * run there is no session, and the HUD is hidden behind the title, so nothing is written.
   */
  private syncHud(): void {
    if (!this.host.started) return;
    const hud = this.hud;
    const session = this.host.state;
    const progress = this.runProgress;
    const zone = ZONES[progress.zoneIndex];
    // Zone 1 also shows the control hints (move, aim, shoot) from the first frame (requirement 13.5).
    hud.setOrders(zone.name, ZONE_GOALS[zone.id], progress.correctInZone, zone.quota, ZONE_HINTS[zone.id]);
    // With a presenter, the prompt changes when a question is presented (after the burst or the card),
    // not when the session moves on.
    if (this.presenter === null) {
      const current = session.current;
      if (current === null) hud.setQuestion('', false);
      else hud.setQuestion(current.question.prompt, current.comeback);
    }
    hud.setWax(this.candle.wax);
    hud.setStreak(session.streak);
    hud.setScore(session.score);
    // The boss bar shows in the Bell Tower: three segments, one emptied per phase broken (requirements 16.4, 16.5).
    hud.setBoss(bossSegmentsLeft(progress));
    hud.setCrosshair(this.screenState.name === 'playing');
    // The hit marker (0.15 s) and the candle bar flash on wax loss (requirements 24.1, 24.8).
    // Relaxed_Mode hides the ability row (requirement 27.6).
    hud.setAbilitiesHidden?.(this.settings.relaxed);
    hud.setHitMarker?.(this.feedback.markerLeft > 0);
    hud.setWaxFlash?.(this.feedback.waxLeft > 0);
    // The "Subtitles" setting only hides the bar. The queue keeps its timing and the radio still pulses while
    // Mortimer speaks, so the lines replay the same with the switch on or off (requirements 25.8, 25.14).
    hud.setSubtitle(this.settings.subtitles ? this.subtitleText : null);
    // While the explanation card is open the band moves up under the question scroll, so it never covers
    // the card (requirements 17.8, 25.7). The card lock holds the card open state.
    hud.setSubtitleRaised(this.cardLock.shown);
    hud.setRadio(this.subtitleText !== null);
    // The veil is on exactly while the candle is dimming (requirement 11.6).
    hud.setDim(this.candle.phase === 'dimming');
  }

  /**
   * One frame, in a fixed order. Answer handling, zone changes and screen changes run in the event
   * handlers below, not in here, so nothing in this method allocates.
   */
  frame(realDtSeconds: number): void {
    const realDt = realDtSeconds > MAX_FRAME_SECONDS ? MAX_FRAME_SECONDS : realDtSeconds > 0 ? realDtSeconds : 0;
    this.elapsed += realDt;

    // 1. input: the router applies held arrow keys to the player (requirement 5.6). The router only
    // holds them in play and drops them on blur, and the player only turns on simulation time.
    this.player.setTurnInput(this.router.turnYaw, this.router.turnPitch);
    // The hit feedback timers run on the real clock (they stand still under a menu). When the 0.1 s of a flash
    // are over, the target goes back to its own color before the views below draw it.
    const feedback = this.feedback;
    const feedbackDt = realClockRuns(this.screenState.name) ? realDt : 0;
    if ((hitFeedbackRules.step(feedback, feedbackDt) & hitFeedbackRules.FeedbackStep.FlashEnded) !== 0) {
      this.hitFlash?.set(feedback.flashKind, feedback.flashRef, false);
    }
    // 2. lock: the card lock and the blaster cooldown count real time. The lock waits while the pause
    // menu covers the card, so a pause never gives a free dismissal (requirements 8.5, 8.9).
    if (this.screenState.name === 'explanation') cardLockRules.step(this.cardLock, realDt);
    blasterRules.step(this.blaster, realDt);
    this.fireQueuedDigit();
    this.card?.setReady(cardLockRules.canDismiss(this.cardLock));
    // 3. scale: everything below that moves in the world runs on simulation time.
    const simDt = realDt * simScale(this.screenState.name, this.settings);
    // 4. player. On the title screen (and settings opened from it) the camera flies through the street instead.
    // The player stands still during the victory banner (player input is off there).
    if (simDt > 0 && !this.dev?.freeCamera && this.screenState.name !== 'victory') this.player.update(simDt);
    if (this.screenState.name === 'title' || (this.screenState.name === 'settings' && this.screenState.returnTo === 'title')) {
      this.titleClock += realDt;
      if (!this.dev?.freeCamera) this.titleCamera.update(this.titleClock);
    }
    // 5. targets: the set is cleared, then the wisps drift and write their spheres into it. The puzzle
    // objects (candles, spirits) step and write theirs next, and the boss follows (task 25); the skeletons
    // write theirs after they moved, below. The digit keys project every entry of the set (`CameraAim`).
    this.targets.count = 0;
    if (this.wisps) {
      this.wisps.update(simDt);
      this.wisps.writeTargets(this.targets);
    }
    if (this.presenter !== null) {
      this.presenter.update(simDt);
      this.presenter.writeTargets(this.targets);
    }
    // 6. enemies: the enemy director spawns, the skeleton brains step and the actors move, then their
    // spheres join the target set and a touch takes wax from the candle.
    if (this.skeletons !== null) this.stepEnemies(this.skeletons, simDt);
    // 7. boss: the seeds fly with the world views below; a seed that touches the player takes wax here.
    if (this.boss !== null) this.stepBoss(simDt);
    // 8. candle: the dim counts real time, the grace after a relight counts simulation time. Then the
    // narrator's subtitle queue moves on (real time). Both stand still under a menu.
    const clockDt = realClockRuns(this.screenState.name) ? realDt : 0;
    // The HUD sync below reads the new wax and the lit phase; the relight only needs its sound here.
    if (candleRules.step(this.candle, clockDt, simDt) === candleRules.CandleEffect.Relit) {
      this.audio?.play('relight');
      // A candle that went out before Relaxed_Mode was switched on relights to full (requirement 27.3).
      if (this.settings.relaxed) this.candle.wax = MAX_WAX;
    }
    const subtitlesRun = subtitleClockRuns(this.screenState.name);
    const subtitleChange = this.narrator.step(subtitlesRun ? realDt : 0);
    if (subtitleChange === 1) {
      this.subtitleText = this.narrator.line;
      this.crackleDue = true;
    } else if (subtitleChange === -1) this.subtitleText = null;
    // One crackle per line shown, whether or not the subtitle bar is on (requirement 25.12). A line that starts
    // under a menu waits for the clock, so a pause stays silent.
    if (this.crackleDue && subtitlesRun) {
      this.crackleDue = false;
      this.audio?.narratorLine?.();
    }
    // The zone change runs on real time: banner, black, swap, back in.
    if (this.screenState.name === 'zoneTransition') this.stepZoneTransition(realDt);
    // The victory banner counts real time, then the results open.
    if (this.screenState.name === 'victory') this.stepVictory(realDt);
    // 9. dawn: the `timeOfDay` blend runs on the real clock (it stands still under a menu, runs through the zone fade
    // and the victory banner) and feeds the sky. The dev T scrub pauses it while held, so the two never fight.
    if (this.dev?.scrubbing !== true) {
      dawnRules.step(this.dawn, clockDt);
      this.applyDawn();
    }
    // 10. views: the world animates; the sprites fly; the blaster follows the camera and plays its recoil.
    // The burst of a correct answer plays on simulation time, then the next question shows (requirement 7.6).
    if (this.nextQuestionIn > 0) {
      this.nextQuestionIn -= simDt;
      if (this.nextQuestionIn <= 0) {
        this.nextQuestionIn = 0;
        // The answer that met the zone quota shows no next question: the zone changes instead (requirement 12.5).
        if (this.zoneCompleteQueued) {
          this.zoneCompleteQueued = false;
          this.beginZoneTransition();
        } else if (this.levelCompleteQueued) {
          // The last zone's quota is met (the third boss phase): the warden bursts into candy, the "VICTORY!"
          // banner shows, and the results open after it (requirements 16.9, 16.10, 18.1).
          this.levelCompleteQueued = false;
          this.beginVictory();
        } else {
          this.presentCurrent();
        }
      }
    }
    this.vfx?.update(simDt);
    // The Crypt's doors slide on simulation time (they idle outside the Crypt and cost one loop of 4).
    this.zones?.cryptDoors?.()?.update(simDt);
    this.world.update(simDt, this.elapsed);
    this.weapon.setVisible(showsWeapon(this.screenState));
    this.weapon.update(realDt);
    // 11. hud: change only writes.
    this.syncHud();
    // 12. render.
    this.renderer.render(realDt);
    // 13. dev: only when the dev tools are loaded.
    this.dev?.endFrame(realDt);
  }

  /**
   * Stage 6 of the frame (requirements 10.1, 10.3). The director spawns one skeleton every 8 seconds while
   * fewer than the zone cap are alive; a spawn that finds no point out of view and 12 m away is tried again
   * soon. The answer that meets a zone quota has already collapsed every skeleton, so none spawns after it.
   * A touch counts only while the world runs, and the wax follows the card rule of any other damage.
   * Allocation free.
   */
  private stepEnemies(skeletons: GameSkeletons, simDt: number): void {
    const director = this.director;
    if (!this.zoneCompleteQueued && !this.levelCompleteQueued && enemyDirectorRules.step(director, simDt)) {
      if (!skeletons.spawn()) enemyDirectorRules.retrySpawn(director);
    }
    skeletons.update(simDt);
    skeletons.writeTargets(this.targets);
    if (!(simDt > 0)) return;
    const touches = skeletons.contact();
    if (touches > 0 && !this.settings.relaxed) this.hurt(candleRules.CONTACT_WAX * touches, 'contact', this.cardLock.shown);
  }

  /**
   * Stage 7 of the frame (requirement 16.8): a seed that touches the player takes 5 wax from the candle, by the same
   * rule as any other damage (none during the grace after a relight, and a candle out waits for a shown card). Only
   * while the world runs in the Bell Tower. Allocation free.
   */
  private stepBoss(simDt: number): void {
    if (!(simDt > 0) || this.boss === null || !inBellTower(this.runProgress)) return;
    const hits = this.boss.seedContact();
    // Relaxed_Mode has no seeds, so a seed that still touches the player takes no wax (requirements 27.2, 27.3).
    if (hits > 0 && !this.settings.relaxed) this.hurt(candleRules.SEED_WAX * hits, 'seed', this.cardLock.shown);
  }

  /** The pointer lock changed. A lost lock pauses play. */
  onLockChange(locked: boolean): void {
    this.pointerLocked = locked;
    this.router.lockChanged(locked);
    // The pointer lock coming back while the pause menu shows is the way back into play (the Resume button asks for it).
    if (locked && this.screenState.name === 'paused') this.onResume();
  }

  private dispatch(event: ScreenEvent): void {
    const previous = this.screenState;
    const next = reduce(previous, event);
    if (next === previous) return;
    this.screenState = next;
    // The results open: Mortimer says his closing line (requirement 25.6).
    if (next.name === 'results' && previous.name !== 'results') this.narrator.sayFinish();
    if (isMenuScreen(next.name)) this.platform.releaseLock();
    this.onScreenChange?.(next, previous);
  }

  /**
   * Left click or Space in play (requirements 5.2 to 5.4): one hitscan shot along the camera ray
   * when the blaster is ready. A wall or prop closer than a target makes the shot a miss.
   */
  private onFire(): void {
    if (this.screenState.name !== 'playing') return;
    if (!blasterRules.tryFire(this.blaster)) return;
    this.shoot(this.aim.firstHit(this.targets));
  }

  /**
   * Digit 1 to 8 in play (requirement 5.7): fires at the Nth answer target from the left on screen.
   * Without such a target the key does nothing and the blaster stays ready. During the cooldown the press is
   * queued instead of dropped, and `fireQueuedDigit` fires it when the cooldown ends.
   */
  private onDigit(n: number): void {
    if (this.screenState.name !== 'playing') return;
    if (this.blaster.cooldown > 0) {
      blasterRules.queueDigit(this.blaster, n);
      return;
    }
    const target = this.aim.nthFromLeft(this.targets, n);
    if (target < 0) return;
    if (!blasterRules.tryFire(this.blaster)) return;
    this.shoot(target);
  }

  /**
   * Fires the oldest queued digit press once the cooldown is over (one shot per cooldown). The Nth target is
   * picked now, from the targets of the last frame. A press with no such target is dropped and the next one is
   * tried. Outside play the queue is emptied, so a press never fires after a pause or a card. A shot may answer
   * the question, so a frame with a queued shot can allocate, like any shot.
   */
  private fireQueuedDigit(): void {
    const blaster = this.blaster;
    if (blaster.queuedCount === 0) return;
    if (this.screenState.name !== 'playing') {
      blasterRules.clearQueue(blaster);
      return;
    }
    while (blaster.cooldown <= 0) {
      const n = blasterRules.takeQueuedDigit(blaster);
      if (n === 0) return;
      const target = this.aim.nthFromLeft(this.targets, n);
      if (target < 0) continue;
      blasterRules.tryFire(blaster);
      this.shoot(target);
    }
  }

  /**
   * One accepted shot: the recoil, then the hit. A hit on a skeleton knocks it back and dazes it, and
   * never answers anything (requirement 10.4). A hit on an answer target gives the kit a response
   * (requirement 7.1). Puzzles react in later tasks.
   */
  private shoot(target: number): void {
    this.shotCount += 1;
    this.lastHit = target;
    this.weapon.recoil();
    this.audio?.play('shoot');
    if (target < 0 || target >= this.targets.count) return;
    const kind = this.targets.kind[target]!;
    const ref = this.targets.ref[target]!;
    // Any hit shows the marker at the crosshair for 0.15 s (requirement 24.1).
    hitFeedbackRules.markHit(this.feedback);
    if (kind === TargetKind.Skeleton) {
      this.audio?.play('hit');
      this.skeletons?.hit(ref);
      return;
    }
    if (this.presenter !== null) {
      const response = this.presenter.onHit(kind, ref);
      if (response !== null) this.answer(response);
    }
    // The flash starts after the answer, so the white shows over the red of a wrong wisp.
    this.flashTarget(kind, ref);
  }

  /**
   * The shot target turns white for 0.1 s (requirement 24.1). A target that is still flashing is put back first.
   * Skeletons are skinned meshes with no instance color and show the marker, the knockback and the daze stars.
   */
  private flashTarget(kind: number, ref: number): void {
    if (this.hitFlash === null) return;
    const feedback = this.feedback;
    if (hitFeedbackRules.flashing(feedback)) this.hitFlash.set(feedback.flashKind, feedback.flashRef, false);
    hitFeedbackRules.startFlash(feedback, kind, ref);
    this.hitFlash.set(kind, ref, true);
  }

  /** Puts a flashing target back to its color and stops every hit feedback timer (a new run, back to the title). */
  private clearHitFeedback(): void {
    const feedback = this.feedback;
    if (hitFeedbackRules.flashing(feedback)) this.hitFlash?.set(feedback.flashKind, feedback.flashRef, false);
    hitFeedbackRules.reset(feedback);
  }

  /**
   * Gives the kit the player's answer and reacts to the result (design "Answer flow"). The kit log
   * entry is the source of truth for correctness (requirement 1.4); `checkAnswer` only picks the type
   * filter of the next question, and both run the same kit function, so they agree. Runs on a shot, so
   * it may allocate.
   */
  private answer(response: AnswerResponse): void {
    const current = this.host.state.current;
    if (current === null) return;
    const question = current.question;
    const types = this.forcedTypes ?? typesForNextPick(this.runProgress, checkAnswer(question, response).correct);
    const entry = this.host.answer(response, types);
    // Presses queued for this question must not fire at the next one.
    blasterRules.clearQueue(this.blaster);
    // Only an answer in quota counts for the zone (requirement 7.3). A met quota in Zones 1 to 3 starts the
    // zone change after the burst; level completion follows in task 16.
    const applied = applyAnswer(this.runProgress, entry.correct);
    this.runProgress = applied.progress;
    // Every Quota_Answer, in every zone and for every boss phase, takes the night 0.1 closer to sunrise. A correct
    // answer beyond a zone goal, a wrong answer and a candle out have outcome 'none' (requirements 26.2 to 26.4).
    if (applied.outcome !== 'none') dawnRules.onQuotaAnswer(this.dawn, this.runProgress.quotaAnswers);
    this.updateCrypt(entry.correct);
    this.narrate(question, entry, applied.outcome);
    // A correct answer in the Bell Tower cracks the shell one more stage (requirement 16.5); the HUD bar follows
    // the progress in the next sync. A wrong answer leaves the phase as it is (requirement 16.7).
    if (entry.correct && this.boss !== null && inBellTower(this.runProgress)) {
      this.boss.setCrackStage(crackStageOf(this.runProgress));
      this.audio?.play('bossCrack');
    }
    // Wisps are answered by option index. A puzzle answer (a string, an index list, a mapping) is no option
    // and finds no wisp; the burst or the puff then happens at the middle of the puzzle on screen.
    const option = typeof response === 'number' ? response : -1;
    const at = this.shotAt;

    if (entry.correct) {
      // The shot wisp bursts into light and candy, the others fade, and the next question follows (requirements 7.2, 7.6).
      // A solved puzzle bursts at its middle and stays on screen, locked, until the next question shows.
      if (this.wisps?.resolveCorrect(option, at) || this.presenter?.answerPoint(at)) this.vfx?.burstCorrect(at.x, at.y, at.z);
      this.audio?.play('correct');
      this.voice?.say({ questionId: question.id, kind: 'correct' });
      // Every skeleton within 10 m collapses into a bone pile, and the answer that meets a zone quota
      // collapses all of them, so the zone is empty when the burst ends (requirements 7.5, 10.8, 10.12).
      if (this.skeletons !== null) {
        if (this.skeletons.collapseInRange(COLLAPSE_RADIUS) > 0) this.audio?.play('boneCollapse');
        if (applied.outcome === 'zoneComplete' || applied.outcome === 'levelComplete') this.skeletons.collapseAll();
      }
      this.nextQuestionIn = NEXT_QUESTION_DELAY;
      this.zoneCompleteQueued = applied.outcome === 'zoneComplete';
      this.levelCompleteQueued = applied.outcome === 'levelComplete';
      return;
    }
    // The shot wisp turns red and splits, and the card shows at once (requirements 8.1, 8.2, 8.10). A wrong
    // order, match or numeric answer puts the puzzle objects back to their start (requirement 9.8) and shows
    // the same card: `buildCardContent` handles every question type.
    if (this.wisps?.resolveWrong(option, at) || this.presenter?.answerPoint(at)) this.vfx?.puffWrong(at.x, at.y, at.z);
    this.presenter?.resetPuzzle();
    this.audio?.play('wrong');
    this.voice?.say({ questionId: question.id, kind: 'wrong' });
    cardLockRules.show(this.cardLock);
    this.card?.show(buildCardContent(question, entry.feedback));
    this.dispatch({ type: 'wrongAnswer' });
    // Wax for the wrong answer: 5 in Zones 2 to 4, none in Zone 1 and none in relaxed mode (requirements 11.2, 11.4).
    // The card is shown, so a candle that goes out waits for it to be dismissed (requirement 11.5).
    const wax = candleRules.wrongAnswerWax(ZONES[this.runProgress.zoneIndex], this.settings.relaxed);
    if (wax > 0) this.hurt(wax, 'wrong', true);
    // In the Bell Tower the warden throws a volley of seeds, and the phase stays (requirements 16.6, 16.7). The kit
    // has already picked the next question, with its normal comeback rule. Relaxed mode has no seeds.
    if (inBellTower(this.runProgress) && !this.settings.relaxed) this.boss?.startVolley();
  }

  /**
   * Mortimer reacts to the answer the kit just took (requirements 25.1 to 25.5), in this order: the line for the
   * answer (a right answer, or the wrong answer sequence of roast, reason and explanation), the streak line when
   * the kit streak reached a multiple of 3, the boss line when a Bell Tower phase broke and the fight goes on,
   * and the comeback line when the kit picked a comeback question. The roast goes to the subtitle bar; the card
   * keeps the teaching. Runs on a shot, so it may allocate.
   */
  private narrate(question: Question, entry: SessionLogEntry, outcome: ProgressOutcome): void {
    const narrator = this.narrator;
    const state = this.host.state;
    if (entry.correct) {
      narrator.sayCorrect(state.streak);
      // A phase broke and the next one starts. The last phase ends the level with the victory instead.
      if (outcome === 'counted' && inBellTower(this.runProgress)) narrator.sayBoss();
    } else {
      narrator.sayWrong(question.explanation, entry.feedback);
    }
    if (state.current?.comeback === true) narrator.sayComeback();
  }

  /**
   * Answers the question on screen with `response`, as a shot or a keypad entry would. The dev tools answer
   * through this for screenshots and scripts. Only works while playing and while no burst is waiting.
   */
  submitAnswer(response: AnswerResponse): void {
    // Not during the burst of the last answer: no question is on screen then, and a shot cannot reach one.
    if (this.screenState.name !== 'playing' || this.nextQuestionIn > 0) return;
    this.answer(response);
  }

  /**
   * The Crypt reacts to the kit result (requirements 15.4 to 15.6): a correct answer opens the station the
   * question stood at, a wrong one leaves it closed (`applyResult`; the puzzle reset and the card are the
   * common wrong answer path). The exit to the Bell Tower opens with the second station. The zone then
   * completes through the zone quota of 2, which is the same two answers. Does nothing outside the Crypt.
   */
  private updateCrypt(correct: boolean): void {
    const station = this.cryptStation;
    if (station === null) return;
    this.crypt = applyResult(this.crypt, station, correct);
    if (!correct) return;
    const doors = this.zones?.cryptDoors?.() ?? null;
    doors?.open(station);
    if (exitOpen(this.crypt)) doors?.open('exit');
  }

  /**
   * Sets the candle wax, for the dev tools (`window.__game.setWax`). Lowering it takes the difference as
   * damage, so reaching 0 runs the same candle out as a wrong answer (the dim waits for a shown card).
   * Raising it only works on a lit candle. The value is clamped to 0 to `MAX_WAX`.
   */
  setWax(wax: number): void {
    if (!this.host.started || !Number.isFinite(wax)) return;
    const target = Math.min(Math.max(wax, 0), MAX_WAX);
    const candle = this.candle;
    if (target < candle.wax) {
      const before = candle.wax;
      this.onCandleEffect(candleRules.damage(candle, candle.wax - target, 'wrong', this.cardLock.shown));
      if (candle.wax < before) hitFeedbackRules.startWaxFlash(this.feedback);
    } else if (candle.phase === 'lit') {
      candle.wax = target;
    }
  }

  /**
   * Takes wax from the candle by the damage rule and reacts to it. The wax loss sound plays only when wax was
   * really lost, so a hit during the grace after a relight or on a candle that is out stays silent.
   */
  private hurt(amount: number, source: candleRules.DamageSource, cardShown: boolean): void {
    const before = this.candle.wax;
    this.onCandleEffect(candleRules.damage(this.candle, amount, source, cardShown));
    if (this.candle.wax < before) {
      this.audio?.play('waxLoss');
      // The candle bar flashes, the visual cue of the wax loss sound (requirement 24.8).
      hitFeedbackRules.startWaxFlash(this.feedback);
    }
  }

  /**
   * Reacts to what the candle rule asks for. A candle out resets the streak through the kit and queues one
   * `candleOut` line as a subtitle (requirements 11.7, 11.8). Position, question, progress, time of day, score
   * and the session log stay as they are (requirement 11.10): the kit writes no log entry for the reset.
   */
  private onCandleEffect(effect: candleRules.CandleEffect): void {
    if (effect !== candleRules.CandleEffect.StartDim) return;
    this.host.resetStreak();
    this.narrator.say('candleOut');
  }

  /** Removes the sprites, the card and a waiting next question (a new run, back to the title). */
  private clearFeedback(): void {
    this.voice?.stop();
    this.nextQuestionIn = 0;
    this.zoneCompleteQueued = false;
    this.levelCompleteQueued = false;
    this.clearHitFeedback();
    this.skeletons?.clearAll();
    this.vfx?.clear();
    this.card?.hide();
  }

  /**
   * A rune keypad key in play with the altar on screen (requirements 9.1, 9.2): the presenter types it and
   * returns the text, unchanged, when Enter submits it. The answer then takes the same path as a shot on a
   * wisp, so the kit alone decides whether it is right.
   */
  private onKeypad(key: string): void {
    if (this.screenState.name !== 'playing' || this.presenter === null) return;
    const response = this.presenter.onKey(key);
    if (response !== null) this.answer(response);
  }

  /** Any key or click on the card. The lock decides whether the card closes (requirements 8.5, 8.9). */
  private onCardDismiss(): void {
    if (!cardLockRules.tryDismiss(this.cardLock)) return;
    // Hide the card, back to normal speed, and the next question (requirement 8.7).
    this.card?.hide();
    this.dispatch({ type: 'dismissCard' });
    this.presentCurrent();
    // A candle that went out behind the card now dims and relights (requirement 11.5).
    this.onCandleEffect(candleRules.onCardDismissed(this.candle));
  }

  private onPause(): void {
    this.dispatch({ type: 'pause' });
  }

  private onResume(): void {
    this.dispatch({ type: 'resume' });
  }
}
