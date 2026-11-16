/**
 * Rules for matching questions.
 */
import type { ValidationError, ValidationRule } from '../types';
import { normaliseText, questionLabel, questionPath } from './helpers';

/**
 * Pairs must have unique left values and unique right values (after normalisation),
 * otherwise a match is ambiguous.
 *
 * @param pack A structurally valid pack.
 * @returns The errors found, empty when every match question passes.
 */
export const matchRule: ValidationRule = (pack) => {
  const errors: ValidationError[] = [];
  pack.questions.forEach((q, index) => {
    if (q.type !== 'match') return;
    const label = questionLabel(q, index);
    const lefts = new Map<string, number>();
    const rights = new Map<string, number>();
    q.pairs.forEach((pair, i) => {
      const l = normaliseText(pair.left);
      const firstLeft = lefts.get(l);
      if (firstLeft === undefined) lefts.set(l, i);
      else {
        errors.push({
          code: 'match-duplicate-left',
          path: questionPath(index, `pairs[${i}].left`),
          message: `${label}: pairs ${firstLeft + 1} and ${i + 1} have the same left value ("${pair.left}").`,
        });
      }
      const r = normaliseText(pair.right);
      const firstRight = rights.get(r);
      if (firstRight === undefined) rights.set(r, i);
      else {
        errors.push({
          code: 'match-duplicate-right',
          path: questionPath(index, `pairs[${i}].right`),
          message: `${label}: pairs ${firstRight + 1} and ${i + 1} have the same right value ("${pair.right}").`,
        });
      }
    });
  });
  return errors;
};
