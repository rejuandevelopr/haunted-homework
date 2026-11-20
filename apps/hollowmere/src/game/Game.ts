// The game orchestrator (design section 4). It owns the session host, the run progress, the screen
// state and the per frame rule structs, and it runs `frame` in the fixed order of the design "Frame loop".
// This is the skeleton: later tasks fill in the numbered stages (hitscan and answers, HUD, candle effects,
// skeletons, zone worlds, boss, dawn) without changing the order.
import type { QuestionPack } from '@hlk/kit';
import type { DevTools } from '../debug/devTools';
import type { PlayerController } from '../entities/PlayerController';
import type { Renderer } from '../render/Renderer';
import * as blasterRules from '../rules/blaster';
import * as cardLockRules from '../rules/explanationLock';
import { startRun as startRunProgress, type RunProgress } from '../rules/progress';
import { INITIAL_SCREEN, reduce, type ScreenEvent, type ScreenName, type ScreenState } from '../rules/screenFlow';
import type { Settings } from '../rules/settings';
import { simScale } from '../rules/timeScale';
import { resetForZone, createCandle } from '../rules/candle';
import { ZONES } from '../rules/zones';
import { InputRouter, type InputRouterHost } from './InputRouter';
import { SessionHost } from './SessionHost';

/** A frame longer than this (a background tab, a breakpoint) counts as this long. */
export const MAX_FRAME_SECONDS = 0.1;

/** Views that animate with the world: sky, embers, lantern lights, the preview skeleton. */
export interface WorldViews {
  /** `simDt` is scaled by the screen (0 when paused). `elapsed` is real time and never stops. */
  update(simDt: number, elapsed: number): void;
}

export interface GameContext {
  /** A pack that passed `validatePack`. */
  readonly pack: QuestionPack;
  readonly player: Pick<PlayerController, 'update'>;
  readonly renderer: Pick<Renderer, 'render'>;
  readonly world: WorldViews;
  readonly settings: Settings;
  /** The dev tools, or null in production builds. */
  readonly dev: Pick<DevTools, 'freeCamera' | 'endFrame'> | null;
}

export class Game {
  /** The only owner of the kit session (requirement 1.5). */
  readonly host = new SessionHost();
  readonly router: InputRouter;

  private readonly pack: QuestionPack;
  private readonly player: GameContext['player'];
  private readonly renderer: GameContext['renderer'];
  private readonly world: WorldViews;
  private readonly settings: Settings;
  private readonly dev: GameContext['dev'];

  private screenState: ScreenState = INITIAL_SCREEN;
  private runProgress: RunProgress = startRunProgress();
  private readonly candle = createCandle();
  private cardLock = cardLockRules.createCardLock();
  private blaster = blasterRules.createBlaster();
  private elapsed = 0;
  private pointerLocked = false;

  constructor(context: GameContext) {
    this.pack = context.pack;
    this.player = context.player;
    this.renderer = context.renderer;
    this.world = context.world;
    this.settings = context.settings;
    this.dev = context.dev;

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

  /**
   * Opens the game: the pack is ready, and play starts at once. Task 8 puts the title screen between
   * `packReady` and `play`.
   * @param seed From `randomSeed`, or the dev `?seed=` override.
   */
  start(seed: number): void {
    this.dispatch({ type: 'packReady' });
    this.dispatch({ type: 'play', onboarding: false });
    this.startRun(seed);
  }

  /**
   * The start run flow (requirements 1.3, 4.6): a new session with a new seed, Zone 1 progress, a full
   * candle, and nothing left over from an earlier run. Used by Play, a confirmed restart and Play again.
   */
  startRun(seed: number): void {
    this.host.start(this.pack, seed, ZONES[0].types);
    this.runProgress = startRunProgress();
    resetForZone(this.candle);
    this.cardLock = cardLockRules.createCardLock();
    this.blaster = blasterRules.createBlaster();
  }

  /**
   * One frame, in a fixed order. Answer handling, zone changes and screen changes run in the event
   * handlers below, not in here, so nothing in this method allocates.
   */
  frame(realDtSeconds: number): void {
    const realDt = realDtSeconds > MAX_FRAME_SECONDS ? MAX_FRAME_SECONDS : realDtSeconds > 0 ? realDtSeconds : 0;
    this.elapsed += realDt;

    // 1. input: the router applies held arrow keys to the player (`PlayerController.setTurnInput`, task 10).
    // 2. lock: the card lock and the blaster cooldown count real time.
    cardLockRules.step(this.cardLock, realDt);
    blasterRules.step(this.blaster, realDt);
    // 3. scale: everything below that moves in the world runs on simulation time.
    const simDt = realDt * simScale(this.screenState.name, this.settings);
    // 4. player.
    if (simDt > 0 && !this.dev?.freeCamera) this.player.update(simDt);
    // 5. targets: wisps, puzzle objects, skeletons and the boss write their spheres into the target set (tasks 10, 11).
    // 6. enemies: enemy director, skeleton brains (task 18).
    // 7. boss: seed volleys (task 26).
    // 8. candle: `candle.step` and its effects (task 13).
    // 9. dawn: `timeOfDay` blend (SHOULD).
    // 10. views: the world animates.
    this.world.update(simDt, this.elapsed);
    // 11. hud: change only writes (task 9).
    // 12. render.
    this.renderer.render(realDt);
    // 13. dev: only when the dev tools are loaded.
    this.dev?.endFrame(realDt);
  }

  /** The pointer lock changed. A lost lock pauses play. */
  onLockChange(locked: boolean): void {
    this.pointerLocked = locked;
    this.router.lockChanged(locked);
    // Until the pause menu exists (task 8), locking the pointer again is the way back into play.
    if (locked && this.screenState.name === 'paused') this.onResume();
  }

  private dispatch(event: ScreenEvent): void {
    this.screenState = reduce(this.screenState, event);
  }

  private onFire(): void {
    // The shot itself (hitscan, answers, effects) comes with tasks 10 and 11.
    blasterRules.tryFire(this.blaster);
  }

  private onDigit(_n: number): void {
    // Digit keys pick the Nth answer target from the left: task 10.
  }

  private onKeypad(_key: string): void {
    // The rune altar keypad: task 22.
  }

  /** Any key or click on the card. The lock decides whether the card closes (requirements 8.5, 8.9). */
  private onCardDismiss(): void {
    if (cardLockRules.tryDismiss(this.cardLock)) this.dispatch({ type: 'dismissCard' });
  }

  private onPause(): void {
    this.dispatch({ type: 'pause' });
  }

  private onResume(): void {
    this.dispatch({ type: 'resume' });
  }
}
