// Pure: the night to sunrise progression and the street lamp bits (design 3.12, requirement 26).
// Per frame, in place: `step` writes into a struct created once and allocates nothing.
// No DOM, no three.js.

/** `timeOfDay` added by every Quota_Answer (requirement 26.2). Ten of them take the night to sunrise. */
export const TIME_OF_DAY_STEP = 0.1;
/** Seconds one Quota_Answer takes to move `timeOfDay`, with an ease in and out (requirement 26.7). */
export const STEP_BLEND_SECONDS = 1;
/** Seconds the last step, the one that reaches 1 (the third boss phase), takes (requirement 26.6). */
export const FINAL_BLEND_SECONDS = 3;

export interface Dawn {
  /** Value when the running blend started. */
  from: number;
  /** Value the blend moves to: always `TIME_OF_DAY_STEP * quotaAnswers`, so rounding never piles up. */
  to: number;
  /** Seconds into the blend. */
  elapsed: number;
  /** Seconds the blend takes. A blend is over when `elapsed >= duration`. */
  duration: number;
  /** The `timeOfDay` to show, 0 to 1. */
  value: number;
  /** Bit mask of the completed zones (bit `i` is `LEVEL_ZONES[i]`): the street lamps that are lit. */
  lampsLit: number;
}

/** A dawn at night with every lamp unlit and no blend running. */
export function createDawn(): Dawn {
  return { from: 0, to: 0, elapsed: STEP_BLEND_SECONDS, duration: STEP_BLEND_SECONDS, value: 0, lampsLit: 0 };
}

/** A new run (requirements 26.1, 26.8): night, every lamp unlit, no blend. Also used by "Restart level" and "Play again". */
export function resetDawn(d: Dawn): void {
  d.from = 0;
  d.to = 0;
  d.elapsed = STEP_BLEND_SECONDS;
  d.duration = STEP_BLEND_SECONDS;
  d.value = 0;
  d.lampsLit = 0;
}

function targetFor(quotaAnswers: number): number {
  if (!(quotaAnswers > 0)) return 0;
  const target = TIME_OF_DAY_STEP * quotaAnswers;
  return target > 1 ? 1 : target;
}

/**
 * A run that starts in a later zone on purpose (the dev `?zone=`): the quota answers of the earlier zones count
 * as given, so the sky stands at their value at once and the lamps of those zones are lit.
 */
export function startDawnAt(d: Dawn, quotaAnswers: number, zoneIndex: number): void {
  resetDawn(d);
  const value = targetFor(quotaAnswers);
  d.from = value;
  d.to = value;
  d.value = value;
  for (let i = 0; i < zoneIndex && i < 31; i++) d.lampsLit |= 1 << i;
}

/**
 * The Kit reported a Quota_Answer, and `quotaAnswers` is the run total now (requirements 26.2, 26.5). The value
 * blends from where it is to `0.1 * quotaAnswers`, over 1 s, or over 3 s when the target is 1. A correct answer
 * beyond a zone goal, a wrong answer and a candle out never call this (requirements 26.3, 26.4).
 */
export function onQuotaAnswer(d: Dawn, quotaAnswers: number): void {
  const to = targetFor(quotaAnswers);
  if (to === d.to) return;
  d.from = d.value;
  d.to = to;
  d.elapsed = 0;
  d.duration = to >= 1 ? FINAL_BLEND_SECONDS : STEP_BLEND_SECONDS;
}

/** A zone was completed: its street lamps are lit from now on (requirements 26.11, 26.13). */
export function onZoneComplete(d: Dawn, zoneIndex: number): void {
  if (!Number.isInteger(zoneIndex) || zoneIndex < 0 || zoneIndex > 30) return;
  d.lampsLit |= 1 << zoneIndex;
}

/** True when the street lamps of the zone are lit. */
export function lampsLitFor(d: Dawn, zoneIndex: number): boolean {
  return zoneIndex >= 0 && zoneIndex <= 30 && (d.lampsLit & (1 << zoneIndex)) !== 0;
}

/** True while a blend is running. */
export function isBlending(d: Dawn): boolean {
  return d.elapsed < d.duration;
}

/** Moves the blend on by `realDt` seconds: `value = from + (to - from) * smoothstep(elapsed / duration)`. Allocation free. */
export function step(d: Dawn, realDt: number): void {
  if (d.elapsed >= d.duration || !(realDt > 0)) return;
  d.elapsed += realDt;
  if (d.elapsed >= d.duration) {
    d.elapsed = d.duration;
    d.value = d.to;
    return;
  }
  const t = d.elapsed / d.duration;
  const eased = t * t * (3 - 2 * t);
  const value = d.from + (d.to - d.from) * eased;
  d.value = value < 0 ? 0 : value > 1 ? 1 : value;
}
