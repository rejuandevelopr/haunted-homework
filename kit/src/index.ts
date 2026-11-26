/**
 * `@hlk/kit`: the Haunted Homework kit.
 *
 * This file is the public API and nothing else. Apps import from `@hlk/kit`
 * only. Internal pieces (validation rules, the list of unsafe words, small
 * helpers such as `clampDifficulty` and `addPoints`) are not exported.
 *
 * - **Schema**: `questionPackSchema`, the question types and `toJsonSchema`.
 * - **Validation**: `validatePack`, the gate every pack passes before an app loads it.
 * - **Builder**: `parseGenerateInput`, `buildGenerateRequest`, `buildRepairMessage` and `finalizePack` for an AI lesson builder.
 * - **Engine**: `checkAnswer`, `createSession` and `next`, difficulty, scoring and the seeded generator.
 * - **Fractions**: `parseFraction`, `normalise` and `fractionEquals` for numeric answers.
 * - **Loader**: `resolvePackRequest`, `loadPack` (bundled lessons and the API) and `playablePack`.
 * - **Report**: `buildReport`, `reportToJson` and `reportToText`.
 * - **UI**: palette tokens, fonts, answer markers, `healthLabel` and the narrator lines.
 *
 * The kit has no DOM and no Three.js dependency.
 *
 * @packageDocumentation
 */

// Schema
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

// Validation
export { validatePack } from './validate/validatePack';
export { findUnsafeWords } from './validate/contentFilter';
export type { ValidationError, ValidationErrorCode, ValidationResult } from './validate/types';

// AI lesson builder (pure: input checks, prompt text, final touches; no network)
export { GENERATE_LIMITS, GRADE_BANDS, TEACHER_SOURCE_LICENSE } from './builder/limits';
export type { GradeBand } from './builder/limits';
export { generateInputSchema, isPlainHttpsUrl, parseGenerateInput } from './builder/input';
export type { GenerateInput, GenerateInputResult } from './builder/input';
export { MAX_REPAIR_ERRORS, PACK_TOOL_NAME, buildGenerateRequest, buildRepairMessage } from './builder/prompt';
export type { GenerateRequestParts } from './builder/prompt';
export { finalizePack } from './builder/finalize';

// Fractions
export { fractionEquals, fractionToNumber, fractionToString, makeFraction, normalise, parseFraction } from './math/fraction';
export type { Fraction } from './math/fraction';

// Engine: answer checking
export { checkAnswer } from './engine/checkAnswer';
export type { AnswerResponse, AnswerResult, MatchResponse } from './engine/checkAnswer';

// Engine: session, difficulty, scoring and the seeded generator
export { DEFAULT_COMEBACK_GAP, DEFAULT_START_DIFFICULTY, createSession, next } from './engine/session';
export type {
  CurrentQuestion,
  PendingComeback,
  SessionEvent,
  SessionLogEntry,
  SessionOptions,
  SessionState,
} from './engine/session';
export {
  RIGHT_STREAK_TO_RAISE,
  WRONG_STREAK_TO_LOWER,
  createDifficulty,
  updateDifficulty,
} from './engine/difficulty';
export type { DifficultyState } from './engine/difficulty';
export { BASE_POINTS, STREAK_BONUS_FROM, STREAK_MULTIPLIER, pointsForAnswer, pointsForCorrect } from './engine/scoring';
export { nextRandom, randomInt, seedToState } from './engine/rng';
export type { RandomResult } from './engine/rng';

// Report
export {
  MASTERED_MIN_ATTEMPTS,
  NOTHING_TO_REVISE,
  REVISE_BELOW_PERCENT,
  WEAKEST_COUNT,
  buildReport,
  needsRevision,
  skillStatus,
} from './report/buildReport';
export type { LearningReport, SkillReport, SkillStatus, WeakSkill } from './report/buildReport';
export { reportToJson, reportToText } from './report/summary';

// Pack loading: request from the URL, bundled lessons, API fetch, and a playable subset
export { BUNDLED_NAMES, bundledPackJson, isBundledName } from './loader/bundled';
export type { BundledName } from './loader/bundled';
export { PACK_ID_PATTERN, resolvePackRequest } from './loader/packRequest';
export type { PackRequest } from './loader/packRequest';
export { MAX_PACK_BYTES, PACK_TIMEOUT_MS, loadPack } from './loader/loadPack';
export type { LoadPackOptions, PackLoadFailure, PackLoadResult } from './loader/loadPack';
export { PLAYABLE_TYPES, playablePack } from './loader/playablePack';
export type { PlayablePackResult } from './loader/playablePack';

// UI tokens and narrator (plain data, no DOM)
export {
  ANSWER_MARKERS,
  FONTS,
  HEALTH_LABELS,
  MAX_WAX,
  PALETTE,
  PALETTE_NAMES,
  TIME_OF_DAY_COLORS,
  TIME_OF_DAY_KEYS,
  TIME_OF_DAY_NAMES,
  answerMarker,
  healthLabel,
} from './ui/tokens';
export type {
  AnswerMarker,
  HealthLabel,
  PaletteName,
  TimeOfDayColorName,
  TimeOfDayKey,
} from './ui/tokens';
export { NARRATOR_CATEGORIES, NARRATOR_LINES, pickLine, wrongAnswerLines } from './ui/narrator';
export type { NarratorCategory, PickedLine, WrongAnswerLines } from './ui/narrator';

/** Version of the kit package API. */
export const KIT_VERSION = '0.0.0';
