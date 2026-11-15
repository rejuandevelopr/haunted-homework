/** Full candle: 100 wax (game-design.md, Health: the Candle). */
export const MAX_WAX = 100;

/**
 * Funny state labels for the candle health bar, from healthy to nearly out.
 * `minWax` is the lowest wax value (inclusive) that shows the label.
 * Sorted from the highest threshold to the lowest; the last entry covers 0.
 */
export const HEALTH_LABELS: readonly { readonly minWax: number; readonly label: string }[] = [
  { minWax: 76, label: 'FRESHLY BURIED' },
  { minWax: 51, label: 'MOSTLY BONES' },
  { minWax: 26, label: 'RATHER CRUNCHY' },
  { minWax: 1, label: 'ONE FOOT IN THE GRAVE' },
  { minWax: 0, label: 'JUST A WAX PUDDLE' },
];

/** Clamps wax to 0..MAX_WAX. Non finite values count as 0. */
export function clampWax(wax: number): number {
  if (!Number.isFinite(wax)) return 0;
  return Math.min(MAX_WAX, Math.max(0, wax));
}

/** The funny label for a wax value. Out of range values are clamped first. */
export function healthLabel(wax: number): string {
  const value = clampWax(wax);
  for (const entry of HEALTH_LABELS) {
    if (value >= entry.minWax) return entry.label;
  }
  // Unreachable: the last entry starts at 0. Kept for the type checker.
  return HEALTH_LABELS[HEALTH_LABELS.length - 1]?.label ?? '';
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
