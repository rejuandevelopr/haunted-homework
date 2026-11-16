/**
 * Shared types for the pack validator.
 */
import type { QuestionPack } from '../schema/pack';

/** Machine readable name of the rule that produced a validation error. */
export type ValidationErrorCode =
  | 'schema'
  | 'internal'
  | 'too-few-questions'
  | 'too-few-difficulty-levels'
  | 'duplicate-question-id'
  | 'prompt-too-long'
  | 'explanation-too-long'
  | 'mc-correct-index-out-of-range'
  | 'mc-duplicate-options'
  | 'mc-reason-for-correct-option'
  | 'mc-reason-bad-key'
  | 'mc-missing-reason'
  | 'numeric-answer-unparseable'
  | 'order-not-permutation'
  | 'match-duplicate-left'
  | 'match-duplicate-right'
  | 'unsafe-content';

/** One problem found in a pack. */
export interface ValidationError {
  /** Which rule failed. */
  readonly code: ValidationErrorCode;
  /** Where in the pack the problem is, for example `questions[2].options[1]`. Empty for the pack as a whole. */
  readonly path: string;
  /** A readable message that a teacher can act on. */
  readonly message: string;
}

/** Result of `validatePack`: the checked pack, or every problem found. */
export type ValidationResult =
  | { readonly ok: true; readonly pack: QuestionPack }
  | { readonly ok: false; readonly errors: ValidationError[] };

/** A small check over a structurally valid pack. Returns no errors when the pack passes. */
export type ValidationRule = (pack: QuestionPack) => ValidationError[];
