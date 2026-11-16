/**
 * Rules for numeric questions.
 */
import { parseFraction } from '../../math/fraction';
import type { ValidationError, ValidationRule } from '../types';
import { questionLabel, questionPath } from './helpers';

/**
 * Numeric answers must parse: integers, decimals, fractions and mixed numbers.
 * A JSON number is accepted when it is finite (the schema already guarantees that).
 *
 * @param pack A structurally valid pack.
 * @returns The errors found, empty when every numeric answer parses.
 */
export const numericRule: ValidationRule = (pack) => {
  const errors: ValidationError[] = [];
  pack.questions.forEach((q, index) => {
    if (q.type !== 'numeric') return;
    if (typeof q.answer === 'number') {
      if (!Number.isFinite(q.answer)) {
        errors.push({
          code: 'numeric-answer-unparseable',
          path: questionPath(index, 'answer'),
          message: `${questionLabel(q, index)}: the answer is not a finite number.`,
        });
      }
      return;
    }
    if (parseFraction(q.answer) === null) {
      errors.push({
        code: 'numeric-answer-unparseable',
        path: questionPath(index, 'answer'),
        message: `${questionLabel(q, index)}: the answer "${q.answer}" is not a number. Use an integer, a decimal, a fraction like 3/4 or a mixed number like 1 1/2.`,
      });
    }
  });
  return errors;
};
