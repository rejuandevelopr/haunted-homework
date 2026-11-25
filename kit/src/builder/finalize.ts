/**
 * Fixes the fields of a model-written pack that the server decides, before the pack is validated.
 */
import type { GenerateInput } from './input';
import { TEACHER_SOURCE_LICENSE } from './limits';

/**
 * Sets `id`, `gradeBand` and `sources` on a raw pack. `sources` becomes exactly the teacher's source, so a
 * source the model wrote (and may have invented) is dropped. Never throws: anything that is not a plain
 * object comes back unchanged, and the validator then rejects it.
 *
 * @param raw The pack as the model returned it.
 * @param input The checked request the pack was written for.
 * @param id The pack id. Defaults to "draft" for a pack that is not saved yet.
 * @returns A new object. `raw` is not changed.
 */
export function finalizePack(raw: unknown, input: GenerateInput, id = 'draft'): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  return {
    ...(raw as Record<string, unknown>),
    id,
    gradeBand: input.gradeBand,
    sources: [{ title: input.source.title, url: input.source.url, license: TEACHER_SOURCE_LICENSE }],
  };
}
