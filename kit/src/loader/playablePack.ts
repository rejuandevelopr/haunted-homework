import type { Question, QuestionPack, QuestionType } from '../schema/pack';
import { validatePack } from '../validate/validatePack';

/** The question types a simple app can play without puzzle screens. */
export const PLAYABLE_TYPES: readonly QuestionType[] = ['multipleChoice', 'numeric'];

/** The playable copy of a pack and how many questions were left out, or the validation messages. */
export type PlayablePackResult =
  | { readonly ok: true; readonly pack: QuestionPack; readonly skipped: number }
  | { readonly ok: false; readonly messages: readonly string[] };

/**
 * A copy of a pack that holds only the question types an app can play. The copy goes through
 * `validatePack` again, so it fails (for example with fewer than 8 questions) instead of reaching a session.
 * Questions are only selected, never changed.
 *
 * @param pack A validated pack.
 * @param types The types to keep. Default `PLAYABLE_TYPES`.
 */
export function playablePack(pack: QuestionPack, types: readonly QuestionType[] = PLAYABLE_TYPES): PlayablePackResult {
  const questions = pack.questions.filter((q: Question) => types.includes(q.type));
  const result = validatePack({ ...pack, questions });
  if (!result.ok) return { ok: false, messages: result.errors.map((e) => e.message) };
  return { ok: true, pack: result.pack, skipped: pack.questions.length - questions.length };
}
