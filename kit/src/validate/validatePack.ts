/**
 * `validatePack`: the gate every pack passes before an app may load it.
 */
import { questionPackSchema } from '../schema/pack';
import { packRules } from './rules';
import type { ValidationError, ValidationResult } from './types';

/** Most schema errors reported at once, so a badly broken pack gives a short list. */
const MAX_SCHEMA_ERRORS = 25;

function formatPath(path: ReadonlyArray<PropertyKey>): string {
  let out = '';
  for (const part of path) {
    if (typeof part === 'number') out += `[${part}]`;
    else out += out === '' ? String(part) : `.${String(part)}`;
  }
  return out;
}

/**
 * Check a pack (hand written or AI generated) and return it or the problems found.
 *
 * First the structure is checked against the pack schema. If that passes, every
 * content rule runs: one correct multiple choice option, no duplicate options
 * (equivalent fractions count as equal), numeric answers parse, `correctOrder`
 * is a full permutation, unique match pairs, prompt and explanation lengths,
 * at least 8 questions over 2 difficulty levels, and the child safety word filter.
 *
 * Never throws, whatever the input is.
 *
 * @param input Any value, normally parsed JSON.
 * @returns `{ ok: true, pack }` with the typed pack, or `{ ok: false, errors }` with readable messages.
 */
export function validatePack(input: unknown): ValidationResult {
  try {
    const parsed = questionPackSchema.safeParse(input);
    if (!parsed.success) {
      const errors: ValidationError[] = parsed.error.issues.slice(0, MAX_SCHEMA_ERRORS).map((issue) => {
        const path = formatPath(issue.path);
        return {
          code: 'schema',
          path,
          message: path === '' ? issue.message : `${path}: ${issue.message}`,
        };
      });
      return { ok: false, errors };
    }

    const pack = parsed.data;
    const errors = packRules.flatMap((rule) => rule(pack));
    return errors.length === 0 ? { ok: true, pack } : { ok: false, errors };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown error';
    return {
      ok: false,
      errors: [{ code: 'internal', path: '', message: `The pack could not be checked: ${detail}` }],
    };
  }
}
