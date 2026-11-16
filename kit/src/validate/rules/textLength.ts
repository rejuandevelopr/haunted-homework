/**
 * Text length rules.
 */
import type { ValidationError, ValidationRule } from '../types';
import { questionLabel, questionPath } from './helpers';

/** Longest allowed question prompt, in characters. */
export const MAX_PROMPT_LENGTH = 220;
/** Longest allowed explanation, in characters. */
export const MAX_EXPLANATION_LENGTH = 200;

/**
 * Prompts must be at most 220 characters and explanations at most 200 (after trimming).
 *
 * @param pack A structurally valid pack.
 * @returns The errors found, empty when every text is short enough.
 */
export const textLengthRule: ValidationRule = (pack) => {
  const errors: ValidationError[] = [];
  pack.questions.forEach((q, index) => {
    const promptLength = q.prompt.trim().length;
    if (promptLength > MAX_PROMPT_LENGTH) {
      errors.push({
        code: 'prompt-too-long',
        path: questionPath(index, 'prompt'),
        message: `${questionLabel(q, index)}: the prompt is ${promptLength} characters, the limit is ${MAX_PROMPT_LENGTH}.`,
      });
    }
    const explanationLength = q.explanation.trim().length;
    if (explanationLength > MAX_EXPLANATION_LENGTH) {
      errors.push({
        code: 'explanation-too-long',
        path: questionPath(index, 'explanation'),
        message: `${questionLabel(q, index)}: the explanation is ${explanationLength} characters, the limit is ${MAX_EXPLANATION_LENGTH}.`,
      });
    }
  });
  return errors;
};
