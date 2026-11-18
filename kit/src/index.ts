/**
 * Haunted Homework kit public API.
 *
 * Placeholder: later tasks add the schema, validator, engine, report and UI exports.
 */

export {
  MAX_DIFFICULTY,
  MAX_OPTIONS,
  MIN_DIFFICULTY,
  MIN_OPTIONS,
  QUESTION_TYPES,
  SUBJECTS,
  matchPairSchema,
  matchSchema,
  multipleChoiceSchema,
  numericSchema,
  orderSchema,
  questionPackSchema,
  questionSchema,
  sourceSchema,
  toJsonSchema,
} from './schema/pack';
export type {
  MatchQuestion,
  MultipleChoiceQuestion,
  NumericQuestion,
  OrderQuestion,
  Question,
  QuestionPack,
  QuestionType,
  Source,
} from './schema/pack';

export { validatePack } from './validate/validatePack';
export { findUnsafeWords } from './validate/contentFilter';
export type {
  ValidationError,
  ValidationErrorCode,
  ValidationResult,
} from './validate/types';

export { checkAnswer } from './engine/checkAnswer';
export type { AnswerResponse, AnswerResult, MatchResponse } from './engine/checkAnswer';

export { createSession, next } from './engine/session';
export type {
  CurrentQuestion,
  PendingComeback,
  SessionEvent,
  SessionLogEntry,
  SessionOptions,
  SessionState,
} from './engine/session';
export { createDifficulty, updateDifficulty } from './engine/difficulty';
export type { DifficultyState } from './engine/difficulty';
export { pointsForAnswer, pointsForCorrect } from './engine/scoring';
export { nextRandom, randomInt, seedToState } from './engine/rng';
export type { RandomResult } from './engine/rng';

export { buildReport, skillStatus, MASTERED_MIN_ATTEMPTS, WEAKEST_COUNT } from './report/buildReport';
export type { LearningReport, SkillReport, SkillStatus, WeakSkill } from './report/buildReport';
export { reportToJson, reportToText } from './report/summary';

/** Version of the kit package API. */
export const KIT_VERSION = '0.0.0';
