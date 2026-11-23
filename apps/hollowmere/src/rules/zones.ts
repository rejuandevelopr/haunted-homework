// Pure: the four zones of Hollowmere Lane and their numbers (design "Zone rules").
// No DOM, no three.js.
import type { QuestionType } from '@hlk/kit';

export type ZoneId = 'graveyardGate' | 'marketStreet' | 'crypt' | 'bellTower';

export interface ZoneRule {
  readonly id: ZoneId;
  /** Name shown in the orders box. */
  readonly name: string;
  /** Correct answers that complete the zone. */
  readonly quota: number;
  /** Question types the zone prefers. The kit falls back to any type when none are left. */
  readonly types: readonly QuestionType[];
  /** Most skeletons alive at once. */
  readonly skeletonCap: number;
  /** `timeOfDay` when the zone starts: 0.1 times the quotas of the earlier zones. */
  readonly startTimeOfDay: number;
  /** Wax a wrong answer takes from the candle. */
  readonly wrongAnswerWax: number;
  /** Fastest speed of an answer wisp, in meters per second. */
  readonly wispMaxSpeed: number;
}

export const ZONES: readonly [ZoneRule, ZoneRule, ZoneRule, ZoneRule] = [
  {
    id: 'graveyardGate',
    name: 'Graveyard Gate',
    quota: 2,
    types: ['multipleChoice'],
    skeletonCap: 0,
    startTimeOfDay: 0,
    wrongAnswerWax: 0,
    wispMaxSpeed: 0.5,
  },
  {
    id: 'marketStreet',
    name: 'Market Street',
    quota: 3,
    types: ['multipleChoice'],
    skeletonCap: 3,
    startTimeOfDay: 0.2,
    wrongAnswerWax: 5,
    wispMaxSpeed: 1.2,
  },
  {
    id: 'crypt',
    name: 'The Crypt',
    quota: 2,
    types: ['numeric', 'order', 'match'],
    skeletonCap: 2,
    startTimeOfDay: 0.5,
    wrongAnswerWax: 5,
    wispMaxSpeed: 1.2,
  },
  {
    id: 'bellTower',
    name: 'Bell Tower',
    quota: 3,
    types: ['multipleChoice', 'numeric', 'order', 'match'],
    skeletonCap: 2,
    startTimeOfDay: 0.7,
    wrongAnswerWax: 5,
    wispMaxSpeed: 1.2,
  },
];

/** Counted correct answers over the whole level. They take `timeOfDay` from 0 to 1 in steps of 0.1. */
export const TOTAL_QUOTA = 10;

/**
 * The zones the level plays, in order: Graveyard Gate, Market Street, The Crypt and the Bell Tower
 * (requirement 12.1). The level ends when the Bell Tower quota is met, which is the third boss phase.
 */
export const LEVEL_ZONES: readonly ZoneRule[] = [ZONES[0], ZONES[1], ZONES[2], ZONES[3]];
