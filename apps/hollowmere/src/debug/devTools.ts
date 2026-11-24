import type { AnswerResponse, QuestionType } from '@hlk/kit';
import type { PerspectiveCamera } from 'three';
import type { PlayerController } from '../entities/PlayerController';
import { MAX_ANSWER_WISPS, type WispsShowOptions } from '../entities/Wisps';
import { presentAnchorFor } from '../game/zoneAnchors';
import { TIME_OF_DAY_SCRUB_RATE, type TimeOfDay } from '../render/timeOfDay';
import type { Renderer } from '../render/Renderer';
import type { SkeletonBrain } from '../rules/skeletonBrain';
import { LEVEL_ZONES, ZONES, type ZoneId } from '../rules/zones';
import { Debug, type DebugHud } from '../ui/Debug';
import { DEBUG_REFRESH_SECONDS } from '../ui/debugModel';
import { PerfStats, emptyPerfSnapshot, type PerfSnapshot } from './perfStats';
import { playScriptedRun, scriptedResponse, type ScriptHost } from './resultsScript';

/*
 * Every debug helper lives in this file. It is the only importer of `ui/Debug.ts` and
 * `ui/debug.css`, and `main.ts` loads it only through `await import()` inside
 * `if (import.meta.env.DEV)`, so a production build contains none of it
 * (design section 9, requirements 20.1 to 20.4). New debug DOM elements get the class
 * prefix `hlk-debug`.
 */

declare global {
  interface Window {
    /** Dev only: the player controller, for scripted tests and screenshots. */
    __player?: PlayerController;
    /** Dev only, with `?perf=1`: rolling fps and draw call numbers. */
    __perf?: PerfSnapshot & { reset(): void };
    /** Dev only: shows `n` placeholder answer wisps (0 hides them), for the wisp draw call budget. */
    __wisps?: { readonly count: number; show(n: number): void };
    /** Dev only: game helpers for scripted tests and screenshots. */
    __game?: { setWax(n: number): void; answer(correct: boolean): void };
    /** Dev only: the skeleton pool, for scripted tests and screenshots (move a brain, hit one, read modes). */
    __skeletons?: DevSkeletons;
    /** Dev only: the Pumpkin Warden and his seeds, for scripted tests, screenshots and the draw call budget. */
    __warden?: DevWarden;
  }
}

/** What the dev tools use of the game (`game/Game.ts`). */
export interface DevGame {
  setWax(wax: number): void;
  /** The title screen's "Play": a new run with the next seed. */
  play(): void;
  /** The session host, which the scripted run answers through. */
  readonly host: ScriptHost;
  /** Ends the level and opens the results. */
  finishLevel(): void;
  /** Answers the question on screen with `response`, as a shot would (only while playing). */
  submitAnswer(response: AnswerResponse): void;
  /** The screen the game shows now. */
  readonly screen: string;
  /** Where the run is: the zone index in `ZONES`. */
  readonly progress: { readonly zoneIndex: number };
}

/** The skeleton pool as the dev tools use it (`entities/SkeletonPool.ts`). */
export interface DevSkeletons {
  /** The brains, in actor order: a script may move one or read its mode. */
  readonly brains: readonly SkeletonBrain[];
  /** Skeletons in the zone now. */
  readonly activeCount: number;
  /** Puts one skeleton at the next spawn point; `force` skips the distance and view tests. */
  spawn(force?: boolean): boolean;
  /** A blaster hit on the skeleton in pool slot `ref`. */
  hit(ref: number): void;
  /** Collapses every skeleton within `radius` of the player. */
  collapseInRange(radius: number): number;
}

/** The Pumpkin Warden as the dev tools use him (`entities/PumpkinWarden.ts`). */
export interface DevWardenView {
  readonly visible: boolean;
  setPrompt(prompt: string): void;
  setCrackStage(stage: number): void;
  startVolley(): void;
}

/** The seeds as the dev tools use them (`entities/Seeds.ts`). */
export interface DevSeedsView {
  readonly activeCount: number;
  clear(): void;
}

/** What `window.__warden` offers: the warden and his seeds. */
export interface DevWarden extends DevWardenView {
  /** Seeds in the air now. */
  readonly seedCount: number;
  /** Takes every seed away. */
  clearSeeds(): void;
}

/** The Answer Wisps as the dev tools use them (`entities/Wisps.ts`). */
export interface DevWisps {
  readonly count: number;
  show(options: WispsShowOptions): void;
  hide(): void;
}

/** What the dev tools need from the game. */
export interface DevToolsContext {
  readonly renderer: Renderer;
  readonly hud: DebugHud;
  readonly player: PlayerController;
  readonly camera: PerspectiveCamera;
  readonly timeOfDay: TimeOfDay;
  readonly wisps: DevWisps;
  /** True when the zone has a world definition (`ZoneWorlds.has`). */
  readonly hasZoneWorld: (zone: ZoneId) => boolean;
  /** The skeleton pool. */
  readonly skeletons: DevSkeletons;
  /** The Pumpkin Warden and his seeds. */
  readonly warden: DevWardenView;
  readonly seeds: DevSeedsView;
  /** The game, once it exists: the dev tools are installed before `Game` is built. */
  readonly game: () => DevGame | null;
}

/**
 * `n` placeholder option texts for `window.__wisps.show(n)`, clamped to 0 to `MAX_ANSWER_WISPS`
 * (a fraction is rounded down).
 */
export function devWispOptions(n: number): string[] {
  const count = Number.isFinite(n) ? Math.max(0, Math.min(MAX_ANSWER_WISPS, Math.floor(n))) : 0;
  const options: string[] = [];
  for (let i = 0; i < count; i++) options.push(String(i + 1) + '/' + String(i + 2));
  return options;
}

/** What `main.ts` gets back. */
export interface DevTools {
  /** True when `?cam=` placed the camera: the player controller must not move it again. */
  readonly freeCamera: boolean;
  /** `?seed=<n>`: the run seed to use instead of a random one, or null. */
  readonly seed: number | null;
  /**
   * `?screen=title` shows the title screen (the default), `?screen=play` skips it and starts the run.
   * With `?cam=` and no `screen`, the run starts, so the title does not cover the look review.
   */
  readonly startScreen: DevStartScreen;
  /**
   * `?zone=<n>`: the index in `LEVEL_ZONES` where the first run starts (a zone without a world is already
   * replaced by the first zone that has one), or null for the default start.
   */
  readonly startZone: number | null;
  /**
   * `?zone=<n>` for a zone that has a world but is not in `LEVEL_ZONES`: its world stands in the scene in place
   * of the first level zone, at its own start time of day. Null otherwise, and always null now that all four
   * zones are in the level (task 26).
   */
  readonly previewZone: ZoneId | null;
  /**
   * `?type=<type>`: the question type every pick of the run prefers (`multipleChoice`, `numeric`, `order` or
   * `match`), replacing the zone types, or null. Use it with `?screen=play&seed=<n>` to reach a mechanic.
   */
  readonly forceType: QuestionType | null;
  /**
   * `?screen=results`: starts a run, plays the scripted answer list (`?wrong=<n>` wrong answers first, then
   * right ones) to the end of the level and opens the results. Call after `Game.start`.
   */
  showResults(): void;
  /**
   * True while T (or Shift+T) is held. The game pauses the dawn blend then, so the scrub and the blend never
   * fight over `timeOfDay` (requirement 26.2).
   */
  readonly scrubbing: boolean;
  /** Call once per frame, right after the renderer has drawn. */
  endFrame(deltaSeconds: number): void;
}

/**
 * `?cam=x,y,z,yawDeg,pitchDeg` as five numbers, or null when the value is missing or
 * malformed.
 */
export function parseCamParam(value: string | null): [number, number, number, number, number] | null {
  if (value === null) return null;
  const parts = value.split(',').map(Number);
  if (parts.length !== 5 || !parts.every(Number.isFinite)) return null;
  return parts as [number, number, number, number, number];
}

/** Where `?screen=` starts the game: the title screen, `play` to skip it and start the run, or `results`. */
export type DevStartScreen = 'title' | 'play' | 'results';

/** `?screen=title`, `?screen=play` or `?screen=results`, or null when the value is missing or unknown. */
export function parseScreenParam(value: string | null): DevStartScreen | null {
  return value === 'title' || value === 'play' || value === 'results' ? value : null;
}

/** Most wrong answers `?wrong=<n>` puts at the start of the scripted run. */
export const MAX_SCRIPT_WRONG = 9;

/** `?wrong=<n>` as a whole number from 0 to `MAX_SCRIPT_WRONG`, or 0 when the value is missing or malformed. */
export function parseWrongParam(value: string | null): number {
  if (value === null || !/^\d{1,2}$/.test(value)) return 0;
  return Math.min(Number(value), MAX_SCRIPT_WRONG);
}

/** Largest seed the kit keeps: an unsigned 32 bit integer. */
const MAX_SEED = 0xffffffff;

/** `?seed=<n>` as a whole number from 0 to 4294967295, or null when the value is missing or malformed. */
export function parseSeedParam(value: string | null): number | null {
  if (value === null || !/^\d{1,10}$/.test(value)) return null;
  const seed = Number(value);
  return seed <= MAX_SEED ? seed : null;
}

/** The question types `?type=` accepts (the kit `type` values). */
const QUESTION_TYPES: readonly QuestionType[] = ['multipleChoice', 'numeric', 'order', 'match'];

/**
 * `?type=multipleChoice|numeric|order|match` as a kit question type, or null when the value is missing
 * or unknown. With it, every pick of the run prefers that type, so a screenshot or a script can reach each
 * mechanic (the kit still serves another type when none of that type are left in the pack).
 */
export function parseTypeParam(value: string | null): QuestionType | null {
  return QUESTION_TYPES.find((type) => type === value) ?? null;
}

/** `?stress=1` turns the stress mode on. Anything else leaves it off. */
export function parseStressParam(value: string | null): boolean {
  return value === '1';
}

/** Screens where a stress top up must start over the next time play is on screen. */
const STRESS_RESET_SCREENS: ReadonlySet<string> = new Set(['title', 'loading', 'results', 'confirmRestart']);

/**
 * What the stress mode does at one frame. `stressedZone` is the zone index it already filled (-1 for none),
 * `screen` the game screen and `zoneIndex` the zone of the run. Returns the zone index to fill now (the
 * caller then spawns the maximum wisps and skeletons), or -1 for nothing, and the stressed zone to keep.
 */
export function stressStep(
  stressedZone: number,
  screen: string,
  zoneIndex: number,
): { fill: number; stressedZone: number } {
  if (STRESS_RESET_SCREENS.has(screen)) return { fill: -1, stressedZone: -1 };
  if (screen !== 'playing' || zoneIndex === stressedZone) return { fill: -1, stressedZone };
  return { fill: zoneIndex, stressedZone: zoneIndex };
}

/** `?zone=<n>` as a zone number from 1 to 4, or null when the value is missing or malformed. */
export function parseZoneParam(value: string | null): number | null {
  return value !== null && /^[1-4]$/.test(value) ? Number(value) : null;
}

/**
 * The index in `levelZones` where `?zone=<zoneNumber>` starts the run, and whether it had to fall back.
 * The zone must be in the level and have a world; otherwise the first level zone that has a world is used.
 * Null when no zone was requested, or when no level zone has a world (the game then picks its own start).
 */
export function resolveStartZone(
  zoneNumber: number | null,
  levelZones: readonly { readonly id: ZoneId }[],
  hasWorld: (zone: ZoneId) => boolean,
): { index: number; fellBack: boolean } | null {
  if (zoneNumber === null) return null;
  const wanted = ZONES[zoneNumber - 1]?.id;
  const index = levelZones.findIndex((zone) => zone.id === wanted);
  if (index >= 0 && hasWorld(levelZones[index]!.id)) return { index, fellBack: false };
  const first = levelZones.findIndex((zone) => hasWorld(zone.id));
  return first < 0 ? null : { index: first, fellBack: true };
}

/**
 * The zone `?zone=<zoneNumber>` asks for when it has a world but is not in the level, or null. The game cannot
 * run that zone, so `main.ts` shows its world in place of the first level zone. Every zone is in the level since
 * task 26, so this returns null for all of them.
 */
export function resolvePreviewZone(
  zoneNumber: number | null,
  levelZones: readonly { readonly id: ZoneId }[],
  hasWorld: (zone: ZoneId) => boolean,
): ZoneId | null {
  if (zoneNumber === null) return null;
  const wanted = ZONES[zoneNumber - 1]?.id;
  if (wanted === undefined || levelZones.some((zone) => zone.id === wanted)) return null;
  return hasWorld(wanted) ? wanted : null;
}

export function installDevTools(context: DevToolsContext): DevTools {
  const { renderer, hud, player, camera, timeOfDay, wisps, skeletons, warden, seeds, game } = context;
  const params = new URLSearchParams(window.location.search);

  // F3 shows fps and draw calls; P hides the HUD and downloads a PNG (P again shows the HUD).
  const debug = new Debug(renderer, hud);

  window.__player = player;

  // window.__game.setWax(n) sets the candle wax. Taking it to 0 runs the candle out: the dim, the relight
  // to 50 wax, the streak reset and the narrator line (requirements 11.5 to 11.8).
  window.__game = {
    setWax(n: number): void {
      game()?.setWax(n);
    },
    // window.__game.answer(true | false) answers the question on screen right or wrong, for screenshots and
    // scripts of a boss phase (cracks, volley, victory) without aiming at the right wisp.
    answer(correct: boolean): void {
      const g = game();
      const question = g?.host.state.current?.question;
      if (g === null || question === undefined) return;
      g.submitAnswer(scriptedResponse(question, correct));
    },
  };

  // window.__wisps.show(n) replaces the shown wisps with n placeholder wisps at the Zone 1 anchor, so
  // the draw calls with 1 and with 5 wisps can be compared at the same pose (requirement 19.6).
  window.__wisps = {
    get count() {
      return wisps.count;
    },
    show(n: number): void {
      const options = devWispOptions(n);
      if (options.length === 0) {
        wisps.hide();
        return;
      }
      const anchor = presentAnchorFor(0);
      wisps.show({ options, seed: 1, area: anchor.wispArea, maxSpeed: anchor.wispMaxSpeed, highContrast: false });
    },
  };

  // window.__skeletons is the skeleton pool: scripts move a brain, hit one or read the modes.
  window.__skeletons = skeletons;

  // window.__warden: set the scroll prompt, the crack stage (0 to 3), start a volley and read or clear the seeds.
  window.__warden = {
    get visible() {
      return warden.visible;
    },
    get seedCount() {
      return seeds.activeCount;
    },
    setPrompt: (prompt: string) => warden.setPrompt(prompt),
    setCrackStage: (stage: number) => warden.setCrackStage(stage),
    startVolley: () => warden.startVolley(),
    clearSeeds: () => seeds.clear(),
  };

  // ?stress=1: when play starts in a zone, show the most answer wisps (5) at the zone's anchor and spawn the
  // zone's skeleton cap at its spawn points, ignoring the view and distance tests, so the draw call and frame
  // time budgets can be read at the busiest moment of the zone (requirement 19.1). Once per zone entry.
  const stress = parseStressParam(params.get('stress'));
  let stressedZone = -1;
  const applyStress = (): void => {
    const g = game();
    if (g === null) return;
    // The common frame: play on in the zone that is already filled. `stressStep` says "nothing" for it too, but
    // returns a new object to say so, and this runs every frame.
    if (g.screen === 'playing' && g.progress.zoneIndex === stressedZone) return;
    const step = stressStep(stressedZone, g.screen, g.progress.zoneIndex);
    stressedZone = step.stressedZone;
    if (step.fill < 0) return;
    const anchor = presentAnchorFor(step.fill);
    wisps.show({
      options: devWispOptions(MAX_ANSWER_WISPS),
      seed: 1,
      area: anchor.wispArea,
      maxSpeed: anchor.wispMaxSpeed,
      highContrast: false,
    });
    const cap = ZONES[step.fill]?.skeletonCap ?? 0;
    while (skeletons.activeCount < cap && skeletons.spawn(true)) {
      // spawn() raises activeCount until the zone's cap or the pool is full.
    }
  };

  // ?cam=x,y,z,yawDeg,pitchDeg places the camera (for look review screenshots).
  // The camera then stays where it is, so it can float anywhere.
  let freeCamera = false;
  const cam = parseCamParam(params.get('cam'));
  if (cam) {
    const [x, y, z, yaw, pitch] = cam;
    camera.position.set(x, y, z);
    camera.rotation.set((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ');
    freeCamera = true;
    document.getElementById('lock-hint')?.setAttribute('hidden', '');
  }

  // ?perf=1: rolling fps and draw calls in window.__perf, refreshed 4 times a second.
  let perfStats: PerfStats | null = null;
  let perfSince = 0;
  if (params.get('perf') === '1') {
    const stats = new PerfStats();
    const snapshot = emptyPerfSnapshot();
    perfStats = stats;
    window.__perf = Object.assign(snapshot, {
      reset: () => {
        stats.reset();
        stats.summarize(snapshot);
      },
    });
  }

  // Hold T to scrub time of day toward sunrise, Shift+T back toward night.
  let scrubHeld = false;
  let shiftHeld = false;
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyT') scrubHeld = true;
    shiftHeld = event.shiftKey;
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'KeyT') scrubHeld = false;
    shiftHeld = event.shiftKey;
  });
  window.addEventListener('blur', () => {
    scrubHeld = false;
    shiftHeld = false;
  });

  // ?seed=<n> makes the run repeatable (question order and narrator lines) for screenshots and tests.
  const seed = parseSeedParam(params.get('seed'));

  // ?screen=title|play picks the first screen for screenshots and tests. A free camera defaults to play.
  const startScreen = parseScreenParam(params.get('screen')) ?? (freeCamera ? 'play' : 'title');

  // ?zone=<n> (1 to 4) starts the first run in that zone, with the earlier quotas counted and the start
  // time of day of that zone. A zone without a world falls back to the first zone that has one.
  const zoneValue = params.get('zone');
  const zoneNumber = parseZoneParam(zoneValue);
  if (zoneValue !== null && zoneNumber === null) {
    console.warn('[dev] ?zone=' + zoneValue + ' is not a zone number from 1 to 4, so it is ignored.');
  }
  const previewZone = resolvePreviewZone(zoneNumber, LEVEL_ZONES, context.hasZoneWorld);
  if (previewZone !== null) {
    console.warn('[dev] ?zone=' + String(zoneNumber) + ' is not in the level yet, so its world is only shown for a look.');
  }
  const start = previewZone === null ? resolveStartZone(zoneNumber, LEVEL_ZONES, context.hasZoneWorld) : null;
  if (start?.fellBack) {
    console.warn(
      '[dev] ?zone=' + String(zoneNumber) + ' has no world yet, so the run starts in ' + LEVEL_ZONES[start.index]!.name + '.',
    );
  }
  const startZone = start === null ? null : start.index;

  // ?type=<type> makes every pick of the run prefer one question type (screenshots of each mechanic).
  const typeValue = params.get('type');
  const forceType = parseTypeParam(typeValue);
  if (typeValue !== null && forceType === null) {
    console.warn('[dev] ?type=' + typeValue + ' is not one of multipleChoice, numeric, order or match, so it is ignored.');
  }

  // ?screen=results: the scripted answer list ends the level, then the results open.
  const scriptWrong = parseWrongParam(params.get('wrong'));
  const showResults = (): void => {
    const g = game();
    if (g === null) return;
    g.play();
    playScriptedRun(g.host, scriptWrong);
    g.finishLevel();
  };

  return {
    freeCamera,
    seed,
    startScreen,
    startZone,
    previewZone,
    forceType,
    showResults,
    get scrubbing(): boolean {
      return scrubHeld;
    },
    endFrame(deltaSeconds: number): void {
      if (stress) applyStress();
      if (scrubHeld) timeOfDay.scrub((shiftHeld ? -1 : 1) * TIME_OF_DAY_SCRUB_RATE * deltaSeconds);
      debug.endFrame(deltaSeconds);
      if (perfStats && window.__perf) {
        perfStats.push(deltaSeconds, renderer.drawCalls);
        perfSince += deltaSeconds;
        if (perfSince >= DEBUG_REFRESH_SECONDS) {
          perfSince = 0;
          perfStats.summarize(window.__perf);
        }
      }
    },
  };
}
