/**
 * Spooky UI tokens as plain data (art-style.md, "Moonlit blue and pumpkin").
 *
 * No DOM, no Three.js, no CSS. Apps read these values and decide how to draw
 * them. Colors are `#RRGGBB` strings.
 */

/** Names of the palette tokens, in the order art-style.md lists them. */
export const PALETTE_NAMES = [
  'ink-night',
  'night-navy',
  'dusk-teal',
  'stone-blue',
  'mist',
  'moonlight',
  'bone',
  'pumpkin',
  'candle',
  'slime',
  'blood-candy',
  'ink',
] as const;

/** One palette token name, such as `'pumpkin'`. */
export type PaletteName = (typeof PALETTE_NAMES)[number];

/**
 * The scene palette. The scene is cool blue and teal; only pumpkin, candle
 * and slime are warm or bright. `moonlight` is a key light color only, never
 * a surface color. `bone` and `blood-candy` are for characters and UI.
 */
export const PALETTE: Readonly<Record<PaletteName, string>> = {
  'ink-night': '#0B1424',
  'night-navy': '#142640',
  'dusk-teal': '#1F4A5C',
  'stone-blue': '#4A5A6E',
  mist: '#9FB3C8',
  moonlight: '#DCE8F5',
  bone: '#EDE3CF',
  pumpkin: '#F28C28',
  candle: '#FFD27A',
  slime: '#8BD448',
  'blood-candy': '#D9344A',
  ink: '#0E0F14',
};

/** Names of the sky and light colors used while night turns into sunrise. */
export const TIME_OF_DAY_NAMES = ['dawn-sky', 'dawn-horizon', 'sun', 'day-sky'] as const;

/** One time of day color name, such as `'dawn-sky'`. */
export type TimeOfDayColorName = (typeof TIME_OF_DAY_NAMES)[number];

/** Sky and light colors for dawn and sunrise. Never used for surfaces. */
export const TIME_OF_DAY_COLORS: Readonly<Record<TimeOfDayColorName, string>> = {
  'dawn-sky': '#3A6EA5',
  'dawn-horizon': '#F2A65A',
  sun: '#FFE3A3',
  'day-sky': '#7FB8E6',
};

/** Which colors the sky, fog and key light use at one `timeOfDay` value. */
export interface TimeOfDayKey {
  /** Colors at `timeOfDay` 0, 0.6 and 1 (art-style.md, Time of day). */
  readonly timeOfDay: number;
  /** Token name of the sky top color. */
  readonly skyTop: PaletteName | TimeOfDayColorName;
  /** Token name of the horizon color. */
  readonly horizon: PaletteName | TimeOfDayColorName;
  /** Token name of the fog color. */
  readonly fog: PaletteName | TimeOfDayColorName;
  /** Token name of the key light color. */
  readonly keyLight: PaletteName | TimeOfDayColorName;
}

/** The three `timeOfDay` keys from art-style.md. Apps blend between them. */
export const TIME_OF_DAY_KEYS: readonly TimeOfDayKey[] = [
  { timeOfDay: 0, skyTop: 'night-navy', horizon: 'dusk-teal', fog: 'dusk-teal', keyLight: 'moonlight' },
  { timeOfDay: 0.6, skyTop: 'dawn-sky', horizon: 'dawn-horizon', fog: 'stone-blue', keyLight: 'moonlight' },
  { timeOfDay: 1, skyTop: 'day-sky', horizon: 'dawn-horizon', fog: 'mist', keyLight: 'sun' },
];

/** Font stacks for the three UI font roles. */
export const FONTS = {
  /** Orders and narrator text. */
  typewriter: '"Special Elite", "Courier New", monospace',
  /** Numbers: a bold condensed sans. */
  numbers: '"Oswald", "Arial Narrow", "Impact", sans-serif',
  /** Big titles only. */
  title: '"Creepster", "Impact", fantasy',
} as const;

/** Shapes printed on answer signs so color is never the only cue. */
export const ANSWER_MARKERS = ['circle', 'square', 'triangle', 'diamond'] as const;

/** One answer shape marker. */
export type AnswerMarker = (typeof ANSWER_MARKERS)[number];

/**
 * The shape marker for the option at a given position.
 *
 * @param index Option index. Counting wraps around after the fourth shape.
 * @returns `'circle'`, `'square'`, `'triangle'` or `'diamond'`.
 */
export function answerMarker(index: number): AnswerMarker {
  const count = ANSWER_MARKERS.length;
  const position = ((Math.trunc(index) % count) + count) % count;
  return ANSWER_MARKERS[Number.isFinite(position) ? position : 0] as AnswerMarker;
}

/** Wax at full health. */
export const MAX_WAX = 100;

/** A health label and the lowest wax at which it applies. */
export interface HealthLabel {
  /** The candle themed state label shown on the parchment tag. */
  readonly label: string;
  /** Lowest wax (inclusive) that shows this label. */
  readonly minWax: number;
}

/**
 * Health state labels, from healthiest to weakest. The last one has `minWax` 0.
 * The candle never dies (at 0 wax the zone restarts), so the lowest label
 * stays `ONE LAST SPARK`.
 */
export const HEALTH_LABELS: readonly HealthLabel[] = [
  { label: 'BURNING BRIGHT', minWax: 80 },
  { label: 'STEADY FLAME', minWax: 50 },
  { label: 'FLICKERING', minWax: 20 },
  { label: 'ONE LAST SPARK', minWax: 0 },
];

/**
 * The candle themed state label for the candle health bar.
 *
 * @param wax Current wax, 0 to {@link MAX_WAX}. Values outside the range are clamped.
 * @returns The label for that amount of wax.
 */
export function healthLabel(wax: number): string {
  const safe = Number.isFinite(wax) ? Math.min(MAX_WAX, Math.max(0, wax)) : 0;
  const found = HEALTH_LABELS.find((entry) => safe >= entry.minWax);
  return (found ?? HEALTH_LABELS[HEALTH_LABELS.length - 1])?.label ?? '';
}
