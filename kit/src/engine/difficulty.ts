/**
 * Adaptive difficulty.
 *
 * Two wrong answers in a row lower the level by 1 (never below 1). Three right
 * answers in a row raise it by 1 (never above 5). After a change the counters
 * start again, so the next change needs a fresh run of answers.
 *
 * Pure functions, no randomness.
 */
import { MAX_DIFFICULTY, MIN_DIFFICULTY } from '../schema/pack';

/** Wrong answers in a row that lower the difficulty. */
export const WRONG_STREAK_TO_LOWER = 2;
/** Right answers in a row that raise the difficulty. */
export const RIGHT_STREAK_TO_RAISE = 3;

/** The difficulty level and the runs that decide the next change. */
export interface DifficultyState {
  /** Current target difficulty, from 1 to 5. */
  readonly level: number;
  /** Right answers in a row since the last change. */
  readonly rightInRow: number;
  /** Wrong answers in a row since the last change. */
  readonly wrongInRow: number;
}

/**
 * Round a number to a whole difficulty level between 1 and 5.
 *
 * @param level Any number. `NaN` becomes the lowest level.
 * @returns A whole number from 1 to 5.
 */
export function clampDifficulty(level: number): number {
  if (Number.isNaN(level)) return MIN_DIFFICULTY;
  return Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, Math.round(level)));
}

/**
 * Start a difficulty tracker.
 *
 * @param startLevel The first target difficulty. It is rounded and kept within 1 to 5.
 * @returns A fresh {@link DifficultyState} with empty runs.
 */
export function createDifficulty(startLevel: number): DifficultyState {
  return { level: clampDifficulty(startLevel), rightInRow: 0, wrongInRow: 0 };
}

/**
 * Record one answer and adjust the difficulty.
 *
 * @param state The tracker before the answer.
 * @param correct Whether the answer was right.
 * @returns The tracker after the answer. The level is always within 1 to 5.
 */
export function updateDifficulty(state: DifficultyState, correct: boolean): DifficultyState {
  if (correct) {
    const rightInRow = state.rightInRow + 1;
    if (rightInRow >= RIGHT_STREAK_TO_RAISE) {
      return { level: clampDifficulty(state.level + 1), rightInRow: 0, wrongInRow: 0 };
    }
    return { level: clampDifficulty(state.level), rightInRow, wrongInRow: 0 };
  }
  const wrongInRow = state.wrongInRow + 1;
  if (wrongInRow >= WRONG_STREAK_TO_LOWER) {
    return { level: clampDifficulty(state.level - 1), rightInRow: 0, wrongInRow: 0 };
  }
  return { level: clampDifficulty(state.level), rightInRow: 0, wrongInRow };
}
