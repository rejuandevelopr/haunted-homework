/**
 * Checks what a teacher asks the AI lesson builder for. The Lesson Studio form and the API both use this,
 * so the rules live in one place. It never throws.
 */
import { z } from 'zod';
import { GENERATE_LIMITS, GRADE_BANDS } from './limits';

/**
 * True when `text` is a plain `https` web address: no user name or password, and a host with a dot.
 * Used for teacher sources and for the sources of a pack that is about to be saved, so a stored
 * link can never be `javascript:` or `http:`.
 *
 * @param text Any text.
 */
export function isPlainHttpsUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.username === '' && url.password === '' && url.hostname.includes('.');
  } catch {
    return false;
  }
}

function requiredText(label: string, max: number) {
  return z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be at most ${max} characters.`);
}

/** Schema of a generate request. Unknown fields are rejected. */
export const generateInputSchema = z.strictObject({
  topic: requiredText('Topic', GENERATE_LIMITS.topicMax),
  gradeBand: z.enum(GRADE_BANDS, { error: `Grade band must be one of ${GRADE_BANDS.join(', ')}.` }),
  count: z
    .number({ error: 'Number of questions must be a number.' })
    .int('Number of questions must be a whole number.')
    .min(GENERATE_LIMITS.countMin, `Ask for at least ${GENERATE_LIMITS.countMin} questions.`)
    .max(GENERATE_LIMITS.countMax, `Ask for at most ${GENERATE_LIMITS.countMax} questions.`),
  notes: z
    .string({ error: 'Notes must be text.' })
    .max(GENERATE_LIMITS.notesMax, `Notes must be at most ${GENERATE_LIMITS.notesMax} characters.`)
    .optional()
    .transform((value) => {
      const trimmed = value?.trim();
      return trimmed ? trimmed : undefined;
    }),
  source: z.strictObject({
    title: requiredText('Source title', GENERATE_LIMITS.sourceTitleMax),
    url: z
      .string({ error: 'Source link is required.' })
      .trim()
      .max(GENERATE_LIMITS.sourceUrlMax, `Source link must be at most ${GENERATE_LIMITS.sourceUrlMax} characters.`)
      .refine(isPlainHttpsUrl, 'Source link must be a web address that starts with https://'),
  }),
});

/** A checked generate request. Text fields are trimmed, empty notes become `undefined`. */
export type GenerateInput = z.output<typeof generateInputSchema>;

/** Result of `parseGenerateInput`: the checked request, or readable messages a teacher can act on. */
export type GenerateInputResult =
  | { readonly ok: true; readonly input: GenerateInput }
  | { readonly ok: false; readonly errors: string[] };

/**
 * Checks a raw generate request (for example a parsed JSON body or form values).
 *
 * @param raw Anything.
 * @returns `{ ok: true, input }`, or `{ ok: false, errors }` with one message per problem.
 */
export function parseGenerateInput(raw: unknown): GenerateInputResult {
  const result = generateInputSchema.safeParse(raw);
  if (result.success) return { ok: true, input: result.data };
  const errors = result.error.issues.map((issue) => {
    const path = issue.path.join('.');
    return path === '' ? issue.message : `${path}: ${issue.message}`;
  });
  return { ok: false, errors };
}
