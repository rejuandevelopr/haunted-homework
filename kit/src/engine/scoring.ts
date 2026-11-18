/**
 * Scoring.
 *
 * A right answer is worth 100 points. From the third right answer in a row the
 * answer is worth 1.5 times as much (150). A wrong answer is worth 0. Points are
 * never taken away, so a score can never be negative or go down.
 *
 * Pure functions, no randomness.
 */

/** Points for one right answer. */
export const BASE_POINTS = 100;
/** The streak length from which the bonus applies. */
export const STREAK_BONUS_FROM = 3;
/** Multiplier applied to {@link BASE_POINTS} while the bonus applies. */
export const STREAK_MULTIPLIER = 1.5;

/**
 * Points earned by a right answer.
 *
 * @param streak The streak length including this answer (1 for the first right answer in a row).
 * @returns 150 when `streak` is 3 or more, otherwise 100.
 */
export function pointsForCorrect(streak: number): number {
  return streak >= STREAK_BONUS_FROM ? Math.round(BASE_POINTS * STREAK_MULTIPLIER) : BASE_POINTS;
}

/**
 * Points earned by an answer.
 *
 * @param correct Whether the answer was right.
 * @param streak The streak length including this answer. Ignored for wrong answers.
 * @returns A whole number of points, never negative. Wrong answers earn 0.
 */
export function pointsForAnswer(correct: boolean, streak: number): number {
  return correct ? pointsForCorrect(streak) : 0;
}

/**
 * Add points to a score.
 *
 * @param score The score so far.
 * @param points Points to add. A negative or invalid amount counts as 0.
 * @returns The new score, never below 0 and never below `score` when `score` is valid.
 */
export function addPoints(score: number, points: number): number {
  const safeScore = Number.isFinite(score) && score > 0 ? score : 0;
  const safePoints = Number.isFinite(points) && points > 0 ? points : 0;
  return safeScore + safePoints;
}
