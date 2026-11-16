/**
 * Answer checking for all four question types.
 *
 * Pure functions, no DOM and no randomness. Apps call `checkAnswer` and never
 * compare answers themselves.
 */
import { fractionEquals, fractionToNumber, parseFraction } from '../math/fraction';
import type { Fraction } from '../math/fraction';
import type { MatchQuestion, MultipleChoiceQuestion, NumericQuestion, OrderQuestion, Question } from '../schema/pack';

/**
 * A player's match answer: each left value mapped to the right value the
 * player chose for it, for example `{ "1/2": "0.5", "1/4": "0.25" }`.
 */
export type MatchResponse = Readonly<Record<string, string>>;

/**
 * What a player answered. The expected shape depends on the question type:
 *
 * - `multipleChoice`: the chosen option index (a number).
 * - `numeric`: the typed answer, as text (`"1/2"`, `"0.5"`, `"1 1/2"`) or a number.
 * - `order`: the player's sequence of item indexes, first position first.
 * - `match`: a {@link MatchResponse} from left value to right value.
 *
 * A response of the wrong shape for the question is simply marked wrong.
 */
export type AnswerResponse = number | string | readonly number[] | MatchResponse;

/** The result of checking one answer. */
export interface AnswerResult {
  /** `true` when the answer is fully right. */
  readonly correct: boolean;
  /**
   * Text to show the player. For a right answer and for most wrong answers this
   * is the question's explanation. For a wrong multiple choice answer it is the
   * `distractorReasons` entry of the chosen option when there is one.
   */
  readonly feedback: string;
}

/** Relative slack for tolerance comparisons, so 3.13 vs 3.14 with tolerance 0.01 is not lost to float error. */
const TOLERANCE_SLACK = 1e-9;

function result(correct: boolean, question: Question, reason?: string): AnswerResult {
  return { correct, feedback: reason ?? question.explanation };
}

function checkMultipleChoice(question: MultipleChoiceQuestion, response: unknown): AnswerResult {
  if (typeof response === 'number' && Number.isInteger(response)) {
    if (response === question.correctIndex) return result(true, question);
    const reasons = question.distractorReasons;
    const key = String(response);
    const reason = Object.hasOwn(reasons, key) ? reasons[key] : undefined;
    return result(false, question, reason);
  }
  return result(false, question);
}

/** A numeric value in both exact (fraction) and approximate (float) form. */
interface NumericValue {
  readonly fraction: Fraction | null;
  readonly approx: number;
}

function toNumericValue(input: unknown): NumericValue | null {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return { fraction: parseFraction(String(input)), approx: input };
  }
  if (typeof input === 'string') {
    const fraction = parseFraction(input);
    return fraction === null ? null : { fraction, approx: fractionToNumber(fraction) };
  }
  return null;
}

function numbersMatch(expected: NumericValue, given: NumericValue, tolerance: number): boolean {
  if (expected.fraction !== null && given.fraction !== null) {
    if (fractionEquals(expected.fraction, given.fraction)) return true;
  } else if (expected.approx === given.approx) {
    return true;
  }
  if (!(tolerance > 0)) return false;
  return Math.abs(expected.approx - given.approx) <= tolerance * (1 + TOLERANCE_SLACK);
}

function checkNumeric(question: NumericQuestion, response: unknown): AnswerResult {
  const expected = toNumericValue(question.answer);
  const given = toNumericValue(response);
  if (expected === null || given === null) return result(false, question);
  return result(numbersMatch(expected, given, question.tolerance), question);
}

function checkOrder(question: OrderQuestion, response: unknown): AnswerResult {
  if (!Array.isArray(response)) return result(false, question);
  const given: readonly unknown[] = response;
  const expected = question.correctOrder;
  const correct = given.length === expected.length && expected.every((itemIndex, k) => given[k] === itemIndex);
  return result(correct, question);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkMatch(question: MatchQuestion, response: unknown): AnswerResult {
  if (!isPlainRecord(response)) return result(false, question);
  if (Object.keys(response).length !== question.pairs.length) return result(false, question);
  const correct = question.pairs.every(
    (pair) => Object.hasOwn(response, pair.left) && response[pair.left] === pair.right,
  );
  return result(correct, question);
}

/**
 * Check a player's answer against a question.
 *
 * - **multipleChoice**: correct when the response is the `correctIndex`. A wrong
 *   answer returns that option's `distractorReasons` entry (keyed by the option
 *   index as a string) as feedback, or the question explanation when there is none.
 * - **numeric**: equivalent forms are accepted (`0.5`, `1/2`, `2/4`, `0 2/4`) via the
 *   kit fraction math. An answer within `tolerance` of the expected value is also correct.
 * - **order**: the response is the player's sequence of item indexes. It is correct
 *   when position `k` holds `correctOrder[k]` for every `k`.
 * - **match**: the response maps each left value to the right value the player chose.
 *   It is correct only when every left is matched to its own right and nothing else is mapped.
 *
 * A response of the wrong shape is marked wrong. This function never throws.
 *
 * @param question A validated question.
 * @param response The player's answer, in the shape described by {@link AnswerResponse}.
 * @returns `{ correct, feedback }`. Feedback is always non-empty text for the player.
 */
export function checkAnswer(question: Question, response: AnswerResponse): AnswerResult {
  switch (question.type) {
    case 'multipleChoice':
      return checkMultipleChoice(question, response);
    case 'numeric':
      return checkNumeric(question, response);
    case 'order':
      return checkOrder(question, response);
    case 'match':
      return checkMatch(question, response);
  }
}
