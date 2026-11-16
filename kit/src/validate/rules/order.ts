/**
 * Rules for ordering questions.
 */
import type { ValidationError, ValidationRule } from '../types';
import { questionLabel, questionPath } from './helpers';

/**
 * `correctOrder[k]` is the index in `items` of the item at position k, so it must be a
 * full permutation of `0 .. items.length - 1`: same length, every index once, none outside the range.
 *
 * @param pack A structurally valid pack.
 * @returns The errors found, empty when every order question passes.
 */
export const orderRule: ValidationRule = (pack) => {
  const errors: ValidationError[] = [];
  pack.questions.forEach((q, index) => {
    if (q.type !== 'order') return;
    const n = q.items.length;
    const problems: string[] = [];

    if (q.correctOrder.length !== n) {
      problems.push(`it has ${q.correctOrder.length} entries but there are ${n} items`);
    }
    const outOfRange = q.correctOrder.filter((i) => i >= n);
    if (outOfRange.length > 0) {
      problems.push(`index ${[...new Set(outOfRange)].join(', ')} is not an item (items are 0 to ${n - 1})`);
    }
    const seen = new Set<number>();
    const repeated = new Set<number>();
    for (const i of q.correctOrder) {
      if (seen.has(i)) repeated.add(i);
      seen.add(i);
    }
    if (repeated.size > 0) {
      problems.push(`index ${[...repeated].join(', ')} is listed more than once`);
    }
    const missing: number[] = [];
    for (let i = 0; i < n; i++) if (!seen.has(i)) missing.push(i);
    if (missing.length > 0) {
      problems.push(`item ${missing.join(', ')} is never placed`);
    }

    if (problems.length > 0) {
      errors.push({
        code: 'order-not-permutation',
        path: questionPath(index, 'correctOrder'),
        message: `${questionLabel(q, index)}: correctOrder must use every item index exactly once, but ${problems.join('; ')}.`,
      });
    }
  });
  return errors;
};
