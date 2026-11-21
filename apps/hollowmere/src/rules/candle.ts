// Pure: the candle health rules (design 3.2). Per frame, in place: one mutable struct made once,
// `step` and `damage` write into it and return a small number. No DOM, no three.js, no allocation per call.
// Zone rules and settings decide what damage reaches the candle (zone 1 and relaxed mode send none).
import { MAX_WAX } from '@hlk/kit';
import type { ZoneRule } from './zones';

/** Wax after a relight (requirement 11.6). */
export const RELIGHT_WAX = 50;
/** Wax a skeleton contact takes. */
export const CONTACT_WAX = 10;
/** Wax a boss seed takes. */
export const SEED_WAX = 5;
/** Real seconds the screen stays dim at a candle out (requirement 11.6). */
export const DIM_SECONDS = 1;
/** Sim seconds after a relight in which contact and seeds take no wax (requirement 11.9). */
export const RELIGHT_GRACE_SECONDS = 3;

export type CandlePhase = 'lit' | 'outWaiting' | 'dimming';

export interface Candle {
  wax: number;
  phase: CandlePhase;
  /** Real seconds of dim left while `dimming`. */
  dimLeft: number;
  /** Sim seconds of grace left after a relight. */
  graceLeft: number;
}

/** What the caller must do after a call. Plain object, no enum syntax. */
export const CandleEffect = { None: 0, StartDim: 1, Relit: 2 } as const;
export type CandleEffect = (typeof CandleEffect)[keyof typeof CandleEffect];

export type DamageSource = 'contact' | 'seed' | 'wrong';

/** A full candle, lit, with no grace. */
export function createCandle(): Candle {
  return { wax: MAX_WAX, phase: 'lit', dimLeft: 0, graceLeft: 0 };
}

/**
 * Wax a wrong answer takes in a zone: 5 in Zones 2 to 4 and 0 in Zone 1 (requirements 11.2, 11.4).
 * Relaxed mode takes none at all (requirement 27.3).
 */
export function wrongAnswerWax(zone: Pick<ZoneRule, 'wrongAnswerWax'>, relaxed: boolean): number {
  return relaxed ? 0 : zone.wrongAnswerWax;
}

/** Zone start: full wax and lit (requirement 11.1). */
export function resetForZone(c: Candle): void {
  c.wax = MAX_WAX;
  c.phase = 'lit';
  c.dimLeft = 0;
  c.graceLeft = 0;
}

function startDim(c: Candle): CandleEffect {
  c.phase = 'dimming';
  c.dimLeft = DIM_SECONDS;
  return CandleEffect.StartDim;
}

/**
 * Takes wax from a lit candle. Contact and seed damage is ignored during the relight grace
 * (requirement 11.9); a wrong answer is not (it is not named there). Nothing is taken while the
 * candle is out. When wax reaches 0, `StartDim` is returned, unless the explanation card is shown:
 * then the candle waits for `onCardDismissed` (requirement 11.5).
 */
export function damage(c: Candle, amount: number, source: DamageSource, cardShown: boolean): CandleEffect {
  if (c.phase !== 'lit') return CandleEffect.None;
  if (!(amount > 0)) return CandleEffect.None; // also rejects NaN
  if (source !== 'wrong' && c.graceLeft > 0) return CandleEffect.None;
  const wax = c.wax - amount;
  c.wax = wax > 0 ? (wax < MAX_WAX ? wax : MAX_WAX) : 0;
  if (c.wax > 0) return CandleEffect.None;
  if (cardShown) {
    c.phase = 'outWaiting';
    return CandleEffect.None;
  }
  return startDim(c);
}

/** The card was dismissed. A candle that went out behind it now starts its dim. */
export function onCardDismissed(c: Candle): CandleEffect {
  if (c.phase !== 'outWaiting') return CandleEffect.None;
  return startDim(c);
}

/**
 * Per frame. The dim counts down in real time and the grace in sim time.
 * At the end of the dim the candle reads `RELIGHT_WAX` with `RELIGHT_GRACE_SECONDS` of grace.
 */
export function step(c: Candle, realDt: number, simDt: number): CandleEffect {
  if (c.phase === 'dimming') {
    if (realDt > 0) c.dimLeft -= realDt;
    if (c.dimLeft <= 0) {
      c.dimLeft = 0;
      c.wax = RELIGHT_WAX;
      c.graceLeft = RELIGHT_GRACE_SECONDS;
      c.phase = 'lit';
      return CandleEffect.Relit;
    }
    return CandleEffect.None;
  }
  if (c.phase === 'lit' && c.graceLeft > 0 && simDt > 0) {
    const left = c.graceLeft - simDt;
    c.graceLeft = left > 0 ? left : 0;
  }
  return CandleEffect.None;
}
