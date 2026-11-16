/**
 * Small helpers shared by the validation rules.
 */
import { normalise } from '../../math/fraction';
import type { Question } from '../../schema/pack';

/**
 * Normalise answer text for equality checks: trim, collapse inner spaces and ignore case.
 * Text that is a number in any notation becomes its reduced fraction, so
 * "1/2", "2/4" and "0.5" all give the same key.
 *
 * @param text Option, item or pair text.
 * @returns A key that is equal for texts that mean the same thing.
 */
export function normaliseText(text: string): string {
  const collapsed = text.trim().replace(/\s+/g, ' ').toLowerCase();
  const asNumber = normalise(collapsed);
  return asNumber === null ? collapsed : `#${asNumber}`;
}

/**
 * Path of a question inside the pack.
 *
 * @param index Position in `pack.questions`.
 * @param field Optional field inside the question, for example `options[1]`.
 * @returns For example `questions[2].options[1]`.
 */
export function questionPath(index: number, field?: string): string {
  return field === undefined ? `questions[${index}]` : `questions[${index}].${field}`;
}

/**
 * Human label for a question, used at the start of error messages.
 *
 * @param question The question.
 * @param index Position in `pack.questions`.
 * @returns For example `Question 3 ("frac-3")`.
 */
export function questionLabel(question: Question, index: number): string {
  return `Question ${index + 1} ("${question.id}")`;
}
