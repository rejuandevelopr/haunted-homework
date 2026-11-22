// Pure: zone progress of one run (design 3.1). Event time, immutable.
// No DOM, no three.js. Reads LEVEL_ZONES, so the last listed zone ends the level.
import type { QuestionType } from '@hlk/kit';
import { LEVEL_ZONES, ZONES } from './zones';

export interface RunProgress {
  readonly zoneIndex: 0 | 1 | 2 | 3;
  /** Quota answers in this zone so far. */
  readonly correctInZone: number;
  /** Quota answers in the run so far. */
  readonly quotaAnswers: number;
  readonly levelComplete: boolean;
}

export type ProgressOutcome = 'none' | 'counted' | 'zoneComplete' | 'levelComplete';

/** Index of the last zone of the level, read live so the dev tools can list one more zone (`?zone=3`). */
function lastLevelIndex(): number {
  return LEVEL_ZONES.length - 1;
}

/** Progress at the start of a new run: Zone 1, nothing answered. */
export function startRun(): RunProgress {
  return { zoneIndex: 0, correctInZone: 0, quotaAnswers: 0, levelComplete: false };
}

/**
 * Progress at the start of a run that begins in `LEVEL_ZONES[zoneIndex]`: the quotas of the earlier zones
 * count as done, so `quotaAnswers` keeps the run total. An index outside the level gives Zone 1.
 */
export function startRunAt(zoneIndex: number): RunProgress {
  if (!Number.isInteger(zoneIndex) || zoneIndex <= 0 || zoneIndex > lastLevelIndex()) return startRun();
  let quotaAnswers = 0;
  for (let i = 0; i < zoneIndex; i++) quotaAnswers += ZONES[i]!.quota;
  return { zoneIndex: zoneIndex as RunProgress['zoneIndex'], correctInZone: 0, quotaAnswers, levelComplete: false };
}

/** True when a correct answer given now would be the one that meets the zone quota. */
function meetsQuotaWith(p: RunProgress): boolean {
  if (p.levelComplete) return false;
  const quota = ZONES[p.zoneIndex].quota;
  return p.correctInZone < quota && p.correctInZone + 1 === quota;
}

/**
 * Applies one answer. Only a correct answer counts, and only while the zone quota is not met.
 * The question type is not looked at: a fallback question counts like any other.
 * Completing the last zone in `LEVEL_ZONES` gives `levelComplete`; completing any earlier zone gives `zoneComplete`.
 */
export function applyAnswer(p: RunProgress, correct: boolean): { progress: RunProgress; outcome: ProgressOutcome } {
  if (!correct || p.levelComplete || p.correctInZone >= ZONES[p.zoneIndex].quota) {
    return { progress: p, outcome: 'none' };
  }
  const correctInZone = p.correctInZone + 1;
  const quotaAnswers = p.quotaAnswers + 1;
  if (correctInZone < ZONES[p.zoneIndex].quota) {
    return { progress: { ...p, correctInZone, quotaAnswers }, outcome: 'counted' };
  }
  if (p.zoneIndex >= lastLevelIndex()) {
    return { progress: { ...p, correctInZone, quotaAnswers, levelComplete: true }, outcome: 'levelComplete' };
  }
  return { progress: { ...p, correctInZone, quotaAnswers }, outcome: 'zoneComplete' };
}

/**
 * Moves to the next zone after the transition. Does nothing until the current zone is complete,
 * and does nothing in the last zone of the level.
 */
export function enterNextZone(p: RunProgress): RunProgress {
  if (p.levelComplete || p.zoneIndex >= lastLevelIndex()) return p;
  if (p.correctInZone < ZONES[p.zoneIndex].quota) return p;
  return { ...p, zoneIndex: (p.zoneIndex + 1) as RunProgress['zoneIndex'], correctInZone: 0 };
}

/**
 * Question types to prefer for the pick that follows this answer.
 * A correct answer that meets the quota of a zone before the last one gets the next zone's types.
 * Every other answer, and the last zone, keep the current zone's types.
 */
export function typesForNextPick(p: RunProgress, correct: boolean): readonly QuestionType[] {
  const zone = ZONES[p.zoneIndex];
  if (!correct || !meetsQuotaWith(p)) return zone.types;
  const next = p.zoneIndex < lastLevelIndex() ? LEVEL_ZONES[p.zoneIndex + 1] : undefined;
  return next === undefined ? zone.types : next.types;
}
