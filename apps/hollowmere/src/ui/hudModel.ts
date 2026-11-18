import { healthLabel, MAX_WAX } from '@hlk/kit';

// The candle label and full wax value live in the kit (apps never copy game logic).
export { healthLabel, MAX_WAX };

/** Clamps wax to 0..MAX_WAX. Non finite values count as 0. */
export function clampWax(wax: number): number {
  if (!Number.isFinite(wax)) return 0;
  return Math.min(MAX_WAX, Math.max(0, wax));
}

/** Health bar fill as a percentage, 0 to 100, rounded to a whole number. */
export function waxPercent(wax: number): number {
  return Math.round((clampWax(wax) / MAX_WAX) * 100);
}

export interface HudOrder {
  readonly text: string;
  readonly done: boolean;
}

export interface HudAbility {
  readonly key: string;
  readonly name: string;
  /** Which icon to draw. */
  readonly icon: 'flash' | 'candy' | 'shield';
  /** True while the ability is recharging. */
  readonly cooling: boolean;
}

export interface HudState {
  readonly orders: { readonly title: string; readonly items: readonly HudOrder[] };
  readonly wax: number;
  readonly abilities: readonly HudAbility[];
  readonly ammo: { readonly current: number; readonly max: number };
}

/** The static look test HUD: nothing changes it, it only shows the style. */
export const MOCK_HUD_STATE: HudState = {
  orders: {
    title: 'ORDERS',
    items: [
      { text: 'Shoot the ghost with the right answer', done: true },
      { text: 'Relight the street lamps', done: false },
      { text: 'Reach the Bell Tower', done: false },
    ],
  },
  wax: 65,
  abilities: [
    { key: 'Q', name: 'Lantern Flash', icon: 'flash', cooling: false },
    { key: 'E', name: 'Candy Bomb', icon: 'candy', cooling: false },
    { key: 'R', name: 'Wax Shield', icon: 'shield', cooling: true },
  ],
  ammo: { current: 18, max: 24 },
};
