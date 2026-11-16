/**
 * The list of validation rules `validatePack` runs, in order.
 */
import type { ValidationRule } from '../types';
import { contentSafetyRule } from './contentSafety';
import { matchRule } from './match';
import { multipleChoiceRule } from './multipleChoice';
import { numericRule } from './numeric';
import { orderRule } from './order';
import { packShapeRule } from './packShape';
import { textLengthRule } from './textLength';

/** Every rule, each a small `(pack) => ValidationError[]` function. */
export const packRules: readonly ValidationRule[] = [
  packShapeRule,
  textLengthRule,
  multipleChoiceRule,
  numericRule,
  orderRule,
  matchRule,
  contentSafetyRule,
];

export {
  contentSafetyRule,
  matchRule,
  multipleChoiceRule,
  numericRule,
  orderRule,
  packShapeRule,
  textLengthRule,
};
