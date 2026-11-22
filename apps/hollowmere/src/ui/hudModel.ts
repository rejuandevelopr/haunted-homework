import { healthLabel, MAX_WAX, STREAK_BONUS_FROM } from '@hlk/kit';
import type { ZoneId } from '../rules/zones';

// The candle label, full wax value and streak bonus threshold live in the kit (apps never copy game logic).
export { healthLabel, MAX_WAX, STREAK_BONUS_FROM };

/** Clamps wax to 0..MAX_WAX. Non finite values count as 0. */
export function clampWax(wax: number): number {
  if (!Number.isFinite(wax)) return 0;
  return Math.min(MAX_WAX, Math.max(0, wax));
}

/** Health bar fill as a percentage, 0 to 100, rounded to a whole number. */
export function waxPercent(wax: number): number {
  return Math.round((clampWax(wax) / MAX_WAX) * 100);
}

/** The streak at which the streak meter is full. Longer streaks keep it full. */
export const STREAK_FILL_MAX = 10;

/**
 * Streak meter fill, 0 to 1: `min(streak, STREAK_FILL_MAX) / STREAK_FILL_MAX`
 * (requirement 17.4). Negative streaks and NaN count as 0.
 */
export function streakFill(streak: number): number {
  if (Number.isNaN(streak)) return 0;
  return Math.min(STREAK_FILL_MAX, Math.max(0, streak)) / STREAK_FILL_MAX;
}

/** Streak meter fill as a percentage, 0 to 100, rounded to a whole number. */
export function streakFillPercent(streak: number): number {
  return Math.round(streakFill(streak) * 100);
}

/** Where the bonus marker sits on the streak bar, 0 to 1: the fill at which the kit streak bonus starts. */
export const STREAK_MARKER_FILL = STREAK_BONUS_FROM / STREAK_FILL_MAX;

/** The bonus marker position as a percentage of the bar width, rounded to a whole number. */
export const STREAK_MARKER_PERCENT = Math.round(STREAK_MARKER_FILL * 100);

/** A whole number of at least 0. Non finite values count as 0. */
function wholeAtLeastZero(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** The orders progress text, for example "2 of 3". `done` never shows above `quota`. */
export function ordersProgressText(done: number, quota: number): string {
  const q = wholeAtLeastZero(quota);
  return `${Math.min(q, wholeAtLeastZero(done))} of ${q}`;
}

/** True when the zone goal is reached. A goal of 0 is never shown as done. */
export function ordersDone(done: number, quota: number): boolean {
  const q = wholeAtLeastZero(quota);
  return q > 0 && wholeAtLeastZero(done) >= q;
}

const SCORE_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** The score as shown in the HUD, for example "1,450". Non finite or negative scores show "0". */
export function formatScore(score: number): string {
  return SCORE_FORMAT.format(wholeAtLeastZero(score));
}

/** The Pumpkin Warden has three phases, so his bar has three segments. */
export const BOSS_SEGMENTS = 3;

/** Boss segments left, clamped to 0..BOSS_SEGMENTS. */
export function clampBossSegments(segmentsLeft: number): number {
  return Math.min(BOSS_SEGMENTS, wholeAtLeastZero(segmentsLeft));
}

/**
 * The goal line of the orders box for each zone (requirement 12.6). The progress "2 of 3" sits next to it.
 * One fixed string per zone, so the per frame HUD sync passes the same reference every frame.
 */
export const ZONE_GOALS: Readonly<Record<ZoneId, string>> = {
  graveyardGate: 'Shoot the ghost with the right answer',
  marketStreet: 'Free the market ghosts with right answers',
  crypt: 'Solve the crypt locks to open the exit',
  bellTower: "Crack the Pumpkin Warden's shell",
};

/**
 * Control hints under the goal in the orders box (requirement 13.5): move, aim and shoot, for Zone 1 only.
 * They show from the first frame of play and stay for the whole zone. Zones without an entry show none.
 * One fixed array per zone, so the per frame HUD sync passes the same reference every frame.
 */
export const ZONE_HINTS: Readonly<Partial<Record<ZoneId, readonly string[]>>> = {
  graveyardGate: ['WASD to move', 'Mouse or arrow keys to aim', 'Click or Space to shoot', 'Keys 1 to 4 shoot a ghost'],
};

/** True when both lists hold the same strings in the same order. */
export function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export interface HudAbility {
  readonly key: string;
  readonly name: string;
  /** Which icon to draw. */
  readonly icon: 'flash' | 'candy' | 'shield';
  /** True while the ability is recharging. */
  readonly cooling: boolean;
}

/** The zone goal in the orders box (the arguments of `Hud.setOrders`). */
export interface HudOrders {
  readonly title: string;
  readonly goal: string;
  readonly done: number;
  readonly quota: number;
  /** Control hints under the goal (Zone 1). Empty hides them. */
  readonly hints: readonly string[];
}

/** Everything the HUD shows. `Hud.render` applies a whole state through the change only setters. */
export interface HudState {
  readonly orders: HudOrders;
  readonly question: { readonly prompt: string; readonly rematch: boolean };
  readonly wax: number;
  readonly streak: number;
  readonly score: number;
  /** Boss segments left, or null when there is no boss bar. */
  readonly boss: number | null;
  readonly crosshair: boolean;
  /** The current subtitle line, or null for none. */
  readonly subtitle: string | null;
  readonly abilities: readonly HudAbility[];
}

/** The static look test HUD: nothing changes it, it only shows the style. */
export const MOCK_HUD_STATE: HudState = {
  orders: {
    title: 'ORDERS',
    goal: 'Shoot the ghost with the right answer',
    done: 1,
    quota: 3,
    hints: [],
  },
  question: { prompt: 'Which is bigger than 2/3?', rematch: false },
  wax: 65,
  streak: 4,
  score: 1450,
  boss: null,
  crosshair: false,
  subtitle: null,
  abilities: [
    { key: 'Q', name: 'Lantern Flash', icon: 'flash', cooling: false },
    { key: 'E', name: 'Candy Bomb', icon: 'candy', cooling: false },
    { key: 'R', name: 'Wax Shield', icon: 'shield', cooling: true },
  ],
};
