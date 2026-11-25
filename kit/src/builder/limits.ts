/**
 * Limits for the AI lesson builder input. Apps and the API share them, so a form and a server never disagree.
 */
import { MIN_QUESTIONS } from '../validate/rules/packShape';

/** Grade bands a teacher can pick. They match the `gradeBand` format of a pack ("low-high"). */
export const GRADE_BANDS = ['3-4', '5-6', '7-8'] as const;

/** A grade band a teacher can pick. */
export type GradeBand = (typeof GRADE_BANDS)[number];

/**
 * Size limits for generate requests. The smallest count equals the validator minimum, so every
 * count a teacher can ask for can produce a pack that passes `validatePack`.
 */
export const GENERATE_LIMITS = {
  topicMax: 120,
  notesMax: 4000,
  countMin: MIN_QUESTIONS,
  countMax: 15,
  sourceTitleMax: 160,
  sourceUrlMax: 500,
} as const;

/** License text the builder puts on the teacher's source. */
export const TEACHER_SOURCE_LICENSE = 'Cited by the teacher';
