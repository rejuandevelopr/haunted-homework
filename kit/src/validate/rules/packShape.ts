/**
 * Whole pack rules: size, difficulty spread and unique question ids.
 */
import type { ValidationError, ValidationRule } from '../types';
import { questionPath } from './helpers';

/** Fewest questions a pack may have. */
export const MIN_QUESTIONS = 8;
/** Fewest distinct difficulty levels a pack must cover. */
export const MIN_DIFFICULTY_LEVELS = 2;

/**
 * A pack needs at least 8 questions, at least 2 difficulty levels (so adaptive
 * difficulty has something to adapt), and unique question ids.
 *
 * @param pack A structurally valid pack.
 * @returns The errors found, empty when the pack shape is fine.
 */
export const packShapeRule: ValidationRule = (pack) => {
  const errors: ValidationError[] = [];

  if (pack.questions.length < MIN_QUESTIONS) {
    errors.push({
      code: 'too-few-questions',
      path: 'questions',
      message: `The pack has ${pack.questions.length} questions, it needs at least ${MIN_QUESTIONS}.`,
    });
  }

  const levels = new Set(pack.questions.map((q) => q.difficulty));
  if (levels.size < MIN_DIFFICULTY_LEVELS) {
    errors.push({
      code: 'too-few-difficulty-levels',
      path: 'questions',
      message: `The questions cover ${levels.size} difficulty level(s), the pack needs at least ${MIN_DIFFICULTY_LEVELS}.`,
    });
  }

  const ids = new Set<string>();
  pack.questions.forEach((q, index) => {
    if (ids.has(q.id)) {
      errors.push({
        code: 'duplicate-question-id',
        path: questionPath(index, 'id'),
        message: `Question ${index + 1} reuses the id "${q.id}". Every question id must be unique.`,
      });
    }
    ids.add(q.id);
  });

  return errors;
};
