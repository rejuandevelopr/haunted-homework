/**
 * Question pack schema.
 *
 * This file is the single source of truth for the pack format. The TypeScript
 * types and the JSON schema are both derived from the zod schemas below, so
 * they can never drift apart.
 *
 * The schema checks structure only (shapes, ranges, counts). Content rules such
 * as "exactly one correct option", "no duplicate options after normalisation",
 * text length limits and the child safety filter live in the validator
 * (`validatePack`), which every pack must pass before an app may load it.
 */
import { z } from 'zod';

/** Lowest allowed question difficulty. */
export const MIN_DIFFICULTY = 1;
/** Highest allowed question difficulty. */
export const MAX_DIFFICULTY = 5;
/** Fewest options a multiple choice question may have. */
export const MIN_OPTIONS = 3;
/** Most options a multiple choice question may have. */
export const MAX_OPTIONS = 5;

/** Subjects a pack can be about (matches the Lesson Studio dropdown). */
export const SUBJECTS = ['math', 'science', 'language', 'history', 'other'] as const;

/** The four question types the kit supports. */
export const QUESTION_TYPES = ['multipleChoice', 'numeric', 'order', 'match'] as const;

const nonEmptyText = z.string().trim().min(1);

/** Fields every question carries, whatever its type. */
const questionBase = {
  /** Unique within the pack. */
  id: nonEmptyText,
  /** Difficulty from 1 (easiest) to 5 (hardest). */
  difficulty: z.number().int().min(MIN_DIFFICULTY).max(MAX_DIFFICULTY),
  /** Skill this question practises. The learning report groups results by it. */
  skillTag: nonEmptyText,
  /** The question text shown to the player. */
  prompt: nonEmptyText,
  /** Short, kind explanation of the right answer. Shown after a wrong answer. */
  explanation: nonEmptyText,
};

/**
 * A multiple choice question.
 *
 * `distractorReasons` maps the index of each wrong option, written as a string
 * key ("0", "1", ...), to a short explanation of why that option is wrong. It
 * holds one entry per wrong option and none for the correct one.
 */
export const multipleChoiceSchema = z.strictObject({
  ...questionBase,
  type: z.literal('multipleChoice'),
  options: z.array(nonEmptyText).min(MIN_OPTIONS).max(MAX_OPTIONS),
  /** Index into `options` of the single correct answer. */
  correctIndex: z.number().int().min(0),
  distractorReasons: z.record(z.string().regex(/^\d+$/, 'must be an option index'), nonEmptyText),
});

/**
 * A numeric question. `answer` is a number or a text number such as `"3/4"`,
 * `"1 1/2"` or `"0.75"`. `tolerance` is the largest allowed difference (use 0
 * for an exact answer).
 */
export const numericSchema = z.strictObject({
  ...questionBase,
  type: z.literal('numeric'),
  answer: z.union([z.number().finite(), nonEmptyText]),
  tolerance: z.number().finite().min(0),
});

/**
 * An ordering question. `items` is listed in a scrambled order and
 * `correctOrder[k]` is the index (into `items`) of the item that belongs in
 * position `k`, so `correctOrder` must be a permutation of the item indexes.
 */
export const orderSchema = z.strictObject({
  ...questionBase,
  type: z.literal('order'),
  items: z.array(nonEmptyText).min(2).max(8),
  correctOrder: z.array(z.number().int().min(0)).min(2).max(8),
});

/** One left and right pair in a matching question. */
export const matchPairSchema = z.strictObject({
  left: nonEmptyText,
  right: nonEmptyText,
});

/** A matching question. Each left value goes with exactly one right value. */
export const matchSchema = z.strictObject({
  ...questionBase,
  type: z.literal('match'),
  pairs: z.array(matchPairSchema).min(2).max(8),
});

/** Any question, told apart by its `type` field. */
export const questionSchema = z.discriminatedUnion('type', [
  multipleChoiceSchema,
  numericSchema,
  orderSchema,
  matchSchema,
]);

/** Where a pack's facts come from, for example an open textbook. */
export const sourceSchema = z.strictObject({
  title: nonEmptyText,
  url: z.url(),
  license: nonEmptyText,
});

/** A full question pack: lesson metadata, sources and questions. */
export const questionPackSchema = z.strictObject({
  id: nonEmptyText,
  title: nonEmptyText,
  subject: z.enum(SUBJECTS),
  /** School grades as "low-high", for example "5-6". */
  gradeBand: z.string().regex(/^\d{1,2}-\d{1,2}$/, 'must look like "5-6"'),
  topic: nonEmptyText,
  sources: z.array(sourceSchema),
  questions: z.array(questionSchema).min(1),
});

/** A multiple choice question. */
export type MultipleChoiceQuestion = z.infer<typeof multipleChoiceSchema>;
/** A numeric question. */
export type NumericQuestion = z.infer<typeof numericSchema>;
/** An ordering question. */
export type OrderQuestion = z.infer<typeof orderSchema>;
/** A matching question. */
export type MatchQuestion = z.infer<typeof matchSchema>;
/** Any question. Narrow on the `type` field. */
export type Question = z.infer<typeof questionSchema>;
/** The `type` value of a question. */
export type QuestionType = Question['type'];
/** A pack source citation. */
export type Source = z.infer<typeof sourceSchema>;
/** A full question pack. */
export type QuestionPack = z.infer<typeof questionPackSchema>;

/**
 * Export the pack schema as a JSON Schema document.
 *
 * Useful for prompting the AI builder and for tools outside TypeScript.
 *
 * @returns A JSON Schema (draft 2020-12) object describing `QuestionPack`.
 */
export function toJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(questionPackSchema) as Record<string, unknown>;
}
