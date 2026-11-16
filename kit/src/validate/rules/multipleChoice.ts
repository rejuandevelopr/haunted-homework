/**
 * Rules for multiple choice questions.
 */
import type { ValidationError, ValidationRule } from '../types';
import { normaliseText, questionLabel, questionPath } from './helpers';

/**
 * Multiple choice checks:
 * - `correctIndex` points at an option.
 * - No two options are equal after normalisation (trim, case, equivalent fractions),
 *   which also guarantees that exactly one option is correct.
 * - `distractorReasons` has one entry per wrong option, keyed by its index as a string,
 *   and no entry for the correct option or for an index that does not exist.
 *
 * @param pack A structurally valid pack.
 * @returns The errors found, empty when every multiple choice question passes.
 */
export const multipleChoiceRule: ValidationRule = (pack) => {
  const errors: ValidationError[] = [];
  pack.questions.forEach((q, index) => {
    if (q.type !== 'multipleChoice') return;
    const label = questionLabel(q, index);

    if (q.correctIndex >= q.options.length) {
      errors.push({
        code: 'mc-correct-index-out-of-range',
        path: questionPath(index, 'correctIndex'),
        message: `${label}: correctIndex ${q.correctIndex} does not point at an option (there are ${q.options.length}).`,
      });
    }

    const firstSeen = new Map<string, number>();
    q.options.forEach((option, i) => {
      const key = normaliseText(option);
      const first = firstSeen.get(key);
      if (first === undefined) {
        firstSeen.set(key, i);
        return;
      }
      const involvesCorrect = first === q.correctIndex || i === q.correctIndex;
      errors.push({
        code: 'mc-duplicate-options',
        path: questionPath(index, `options[${i}]`),
        message:
          `${label}: options ${first + 1} ("${q.options[first]}") and ${i + 1} ("${option}") mean the same thing` +
          (involvesCorrect ? ', so more than one option would be correct.' : '.'),
      });
    });

    const reasonKeys = Object.keys(q.distractorReasons);
    for (const key of reasonKeys) {
      const i = Number(key);
      if (!Number.isInteger(i) || i >= q.options.length) {
        errors.push({
          code: 'mc-reason-bad-key',
          path: questionPath(index, `distractorReasons.${key}`),
          message: `${label}: distractorReasons key "${key}" is not the index of an option.`,
        });
      } else if (i === q.correctIndex) {
        errors.push({
          code: 'mc-reason-for-correct-option',
          path: questionPath(index, `distractorReasons.${key}`),
          message: `${label}: distractorReasons has an entry for the correct option (${i}). Only wrong options get a reason.`,
        });
      }
    }
    q.options.forEach((_, i) => {
      if (i !== q.correctIndex && !(String(i) in q.distractorReasons)) {
        errors.push({
          code: 'mc-missing-reason',
          path: questionPath(index, 'distractorReasons'),
          message: `${label}: wrong option ${i + 1} ("${q.options[i]}") has no entry in distractorReasons (key "${i}").`,
        });
      }
    });
  });
  return errors;
};
