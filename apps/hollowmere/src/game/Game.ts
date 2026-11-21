// The game orchestrator (design section 4). It owns the session host, the run progress, the screen
// state and the per frame rule structs, and it runs `frame` in the fixed order of the design "Frame loop".
// This is the skeleton: later tasks fill in the numbered stages (hitscan and answers, HUD, candle effects,
// skeletons, zone worlds, boss, dawn) without changing the order.
import { checkAnswer, MAX_WAX, type AnswerResponse, type CurrentQuestion, type QuestionPack } from '@hlk/kit';
import type { DevTools } from '../debug/devTools';
import type { PlayerController } from '../entities/PlayerController';
import type { Renderer } from '../render/Renderer';
import * as blasterRules from '../rules/blaster';
import * as cardLockRules from '../rules/explanationLock';
import { applyAnswer, startRun as startRunProgress, typesForNextPick, type RunProgress } from '../rules/progress';
import { INITIAL_SCREEN, reduce, type ScreenEvent, type ScreenName, type ScreenState } from '../rules/screenFlow';
import type { Settings } from '../rules/settings';
import { simScale } from '../rules/timeScale';
import * as candleRules from '../rules/candle';
import { ZONES } from '../rules/zones';
import { createTargetSet, type TargetSet } from '../rules/hitscan';
import type { WispPoint } from '../rules/wispPath';
import { buildCardContent, type CardContent } from '../ui/answerText';
import type { Hud } from '../ui/Hud';
import { ZONE_GOALS } from '../ui/hudModel';
import { InputRouter, type InputRouterHost } from './InputRouter';
import { Narrator } from './Narrator';
import type { PresentAnchor } from './QuestionPresenter';
import { SessionHost } from './SessionHost';
import { presentAnchorFor } from './zoneAnchors';

/** A frame longer than this (a background tab, a breakpoint) counts as this long. */
export const MAX_FRAME_SECONDS = 0.1;

/** Simulation seconds the burst of a correct answer plays before the next question shows (requirement 7.6). */
export const NEXT_QUESTION_DELAY = 0.6;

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
  /** A run starts: the player stands at the start of Zone 1, looking down the street, and the sky is at night. */
  placeAtStart(): void;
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
  | 'setDim'
>;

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
  /** The explanation card. Optional, so tests without a DOM can leave it out. */
  readonly card?: GameCard;
  readonly renderer: Pick<Renderer, 'render'>;
  readonly world: WorldViews;
  readonly titleCamera: TitleCamera;
  readonly platform: GamePlatform;
  /** A new run seed for every Play, restart and Play again. Production uses `randomSeed`. */
  readonly newSeed: () => number;
  readonly settings: Settings;
  /** The dev tools, or null in production builds. */
  readonly dev: Pick<DevTools, 'freeCamera' | 'endFrame'> | null;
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
  private readonly card: GameCard | null;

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
  /** Mortimer: the narrator generator and the subtitle queue. */
  private readonly narrator = new Narrator();
  /** The subtitle on screen, or null. Written in the frame when the queue changes. */
  private subtitleText: string | null = null;
  private cardLock = cardLockRules.createCardLock();
  private blaster = blasterRules.createBlaster();
  private elapsed = 0;
  private pointerLocked = false;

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
    this.weapon = context.weapon;
    this.aim = context.aim;
    this.wisps = context.wisps ?? null;
    this.presenter = context.presenter ?? null;
    this.vfx = context.vfx ?? null;
    this.card = context.card ?? null;

    const routerHost: InputRouterHost = {
      screen: () => this.screenState.name,
      pointerLocked: () => this.pointerLocked,
      numericQuestion: () => this.host.started && this.host.state.current?.question.type === 'numeric',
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

  /** "Quit to title" in the pause menu. */
  quitToTitle(): void {
    if (this.screenState.name !== 'paused') return;
    this.titleClock = 0;
    // The title flies through the street: no question, wisps, sprites or card behind the menu.
    this.presenter?.clear();
    this.clearFeedback();
    this.dispatch({ type: 'quitToTitle' });
  }

  /** A settings change: kept for the frame loop, then saved and applied by the platform (requirement 4.7). */
  changeSettings(next: Settings): void {
    this.settings = next;
    this.platform.applySettings(next);
  }

  /** A new seed, a fresh run, the player at the start, and the pointer lock (called from a click). */
  private beginRun(): void {
    this.startRun(this.newSeed());
    void this.platform.requestLock();
  }

  /**
   * The start run flow (requirements 1.3, 4.6): a new session with a new seed, Zone 1 progress, a full
   * candle, and nothing left over from an earlier run. Used by Play, a confirmed restart and Play again.
   */
  startRun(seed: number): void {
    this.platform.placeAtStart();
    this.host.start(this.pack, seed, ZONES[0].types);
    this.runProgress = startRunProgress();
    // Every zone starts with a full candle (requirement 11.1); the zone change of task 14 calls this too.
    candleRules.resetForZone(this.candle);
    this.narrator.begin(seed);
    this.subtitleText = null;
    this.cardLock = cardLockRules.createCardLock();
    this.blaster = blasterRules.createBlaster();
    this.targets.count = 0;
    this.clearFeedback();
    this.wisps?.hide();
    this.shotCount = 0;
    this.lastHit = -1;
    // The first question of the run, with its wisps and the world parchment.
    this.presenter?.begin(seed);
    this.presentCurrent();
    // The HUD shows the new run at once, before the next frame.
    this.syncHud();
  }

  /** Presents the session's current question at the current zone's anchor. Runs on events, not per frame. */
  private presentCurrent(): void {
    this.presenter?.present(this.host.state.current, presentAnchorFor(this.runProgress.zoneIndex));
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
    // Control hints for Zone 1 come with task 15.
    hud.setOrders(zone.name, ZONE_GOALS[zone.id], progress.correctInZone, zone.quota);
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
    // The boss bar comes with the Bell Tower (task 26).
    hud.setBoss(null);
    hud.setCrosshair(this.screenState.name === 'playing');
    hud.setSubtitle(this.subtitleText);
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
    // 2. lock: the card lock and the blaster cooldown count real time. The lock waits while the pause
    // menu covers the card, so a pause never gives a free dismissal (requirements 8.5, 8.9).
    if (this.screenState.name === 'explanation') cardLockRules.step(this.cardLock, realDt);
    blasterRules.step(this.blaster, realDt);
    this.card?.setReady(cardLockRules.canDismiss(this.cardLock));
    // 3. scale: everything below that moves in the world runs on simulation time.
    const simDt = realDt * simScale(this.screenState.name, this.settings);
    // 4. player. On the title screen (and settings opened from it) the camera flies through the street instead.
    if (simDt > 0 && !this.dev?.freeCamera) this.player.update(simDt);
    if (this.screenState.name === 'title' || (this.screenState.name === 'settings' && this.screenState.returnTo === 'title')) {
      this.titleClock += realDt;
      if (!this.dev?.freeCamera) this.titleCamera.update(this.titleClock);
    }
    // 5. targets: the set is cleared, then the wisps drift and write their spheres into it. Puzzle
    // objects, skeletons and the boss follow (tasks 19, 21, 25).
    this.targets.count = 0;
    if (this.wisps) {
      this.wisps.update(simDt);
      this.wisps.writeTargets(this.targets);
    }
    // 6. enemies: enemy director, skeleton brains (task 18).
    // 7. boss: seed volleys (task 26).
    // 8. candle: the dim counts real time, the grace after a relight counts simulation time. Then the
    // narrator's subtitle queue moves on (real time). Both stand still under a menu.
    const clockDt = realClockRuns(this.screenState.name) ? realDt : 0;
    // The relight itself needs no reaction here: the HUD sync below reads the new wax and the lit phase.
    candleRules.step(this.candle, clockDt, simDt);
    const subtitleChange = this.narrator.step(clockDt);
    if (subtitleChange === 1) this.subtitleText = this.narrator.line;
    else if (subtitleChange === -1) this.subtitleText = null;
    // 9. dawn: `timeOfDay` blend (SHOULD).
    // 10. views: the world animates; the sprites fly; the blaster follows the camera and plays its recoil.
    // The burst of a correct answer plays on simulation time, then the next question shows (requirement 7.6).
    if (this.nextQuestionIn > 0) {
      this.nextQuestionIn -= simDt;
      if (this.nextQuestionIn <= 0) {
        this.nextQuestionIn = 0;
        this.presentCurrent();
      }
    }
    this.vfx?.update(simDt);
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
   * Without such a target the key does nothing and the blaster stays ready.
   */
  private onDigit(n: number): void {
    if (this.screenState.name !== 'playing') return;
    const target = this.aim.nthFromLeft(this.targets, n);
    if (target < 0) return;
    if (!blasterRules.tryFire(this.blaster)) return;
    this.shoot(target);
  }

  /**
   * One accepted shot: the recoil, then the hit. A hit on an answer target gives the kit a response
   * (requirement 7.1). Puzzles and skeletons react in later tasks.
   */
  private shoot(target: number): void {
    this.shotCount += 1;
    this.lastHit = target;
    this.weapon.recoil();
    if (target < 0 || target >= this.targets.count || this.presenter === null) return;
    const response = this.presenter.onHit(this.targets.kind[target]!, this.targets.ref[target]!);
    if (response !== null) this.answer(response);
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
    const types = typesForNextPick(this.runProgress, checkAnswer(question, response).correct);
    const entry = this.host.answer(response, types);
    // Only an answer in quota counts for the zone (requirement 7.3). Zone and level completion follow in tasks 14 and 16.
    this.runProgress = applyAnswer(this.runProgress, entry.correct).progress;
    // Wisps are answered by option index; the other mechanics bring their own views.
    const option = typeof response === 'number' ? response : -1;
    const at = this.shotAt;

    if (entry.correct) {
      // The shot wisp bursts into light and candy, the others fade, and the next question follows (requirements 7.2, 7.6).
      if (this.wisps?.resolveCorrect(option, at)) this.vfx?.burstCorrect(at.x, at.y, at.z);
      this.nextQuestionIn = NEXT_QUESTION_DELAY;
      return;
    }
    // The shot wisp turns red and splits, and the card shows at once (requirements 8.1, 8.2, 8.10).
    if (this.wisps?.resolveWrong(option, at)) this.vfx?.puffWrong(at.x, at.y, at.z);
    cardLockRules.show(this.cardLock);
    this.card?.show(buildCardContent(question, entry.feedback));
    this.dispatch({ type: 'wrongAnswer' });
    // Wax for the wrong answer: 5 in Zones 2 to 4, none in Zone 1 and none in relaxed mode (requirements 11.2, 11.4).
    // The card is shown, so a candle that goes out waits for it to be dismissed (requirement 11.5).
    const wax = candleRules.wrongAnswerWax(ZONES[this.runProgress.zoneIndex], this.settings.relaxed);
    if (wax > 0) this.onCandleEffect(candleRules.damage(this.candle, wax, 'wrong', true));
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
      this.onCandleEffect(candleRules.damage(candle, candle.wax - target, 'wrong', this.cardLock.shown));
    } else if (candle.phase === 'lit') {
      candle.wax = target;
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
    this.nextQuestionIn = 0;
    this.vfx?.clear();
    this.card?.hide();
  }

  private onKeypad(_key: string): void {
    // The rune altar keypad: task 22.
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
