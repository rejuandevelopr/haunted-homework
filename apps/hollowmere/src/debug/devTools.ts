import type { PerspectiveCamera } from 'three';
import type { PlayerController } from '../entities/PlayerController';
import { TIME_OF_DAY_SCRUB_RATE, type TimeOfDay } from '../render/timeOfDay';
import type { Renderer } from '../render/Renderer';
import { Debug, type DebugHud } from '../ui/Debug';
import { DEBUG_REFRESH_SECONDS } from '../ui/debugModel';
import { PerfStats, emptyPerfSnapshot, type PerfSnapshot } from './perfStats';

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
  }
}

/** What the dev tools need from the game. */
export interface DevToolsContext {
  readonly renderer: Renderer;
  readonly hud: DebugHud;
  readonly player: PlayerController;
  readonly camera: PerspectiveCamera;
  readonly timeOfDay: TimeOfDay;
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

/** Where `?screen=` starts the game: the title screen, or `play` to skip it and start the run. */
export type DevStartScreen = 'title' | 'play';

/** `?screen=title` or `?screen=play`, or null when the value is missing or unknown. */
export function parseScreenParam(value: string | null): DevStartScreen | null {
  return value === 'title' || value === 'play' ? value : null;
}

/** Largest seed the kit keeps: an unsigned 32 bit integer. */
const MAX_SEED = 0xffffffff;

/** `?seed=<n>` as a whole number from 0 to 4294967295, or null when the value is missing or malformed. */
export function parseSeedParam(value: string | null): number | null {
  if (value === null || !/^\d{1,10}$/.test(value)) return null;
  const seed = Number(value);
  return seed <= MAX_SEED ? seed : null;
}

export function installDevTools(context: DevToolsContext): DevTools {
  const { renderer, hud, player, camera, timeOfDay } = context;
  const params = new URLSearchParams(window.location.search);

  // F3 shows fps and draw calls; P hides the HUD and downloads a PNG (P again shows the HUD).
  const debug = new Debug(renderer, hud);

  window.__player = player;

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

  return {
    freeCamera,
    seed,
    startScreen,
    endFrame(deltaSeconds: number): void {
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
