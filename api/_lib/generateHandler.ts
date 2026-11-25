/**
 * POST /api/generate: topic and a teacher's source in, a validated question pack out. Nothing is stored.
 * The handler is a factory so tests can pass a fake model and a fake database.
 */
import {
  buildGenerateRequest,
  buildRepairMessage,
  finalizePack,
  parseGenerateInput,
  validatePack,
  type GenerateInput,
  type QuestionPack,
  type ValidationError,
} from '@hlk/kit';
import { ModelUnavailableError, type ModelTurn, type PackModel } from './claude';
import { clientHash, clientIp } from './clientKey';
import type { Db } from './db';
import { errorResponse, jsonResponse, readJsonBody } from './http';
import { checkGenerate, purgeExpired } from './rateLimit';

/** Largest generate request body, in bytes. Notes are at most 4,000 characters. */
export const MAX_GENERATE_BODY_BYTES = 32_000;
/** Most validator messages sent back to the caller. */
const MAX_DETAILS = 20;

/** What the handler needs. */
export interface GenerateDeps {
  readonly model: PackModel;
  readonly db: Db;
  readonly now: () => Date;
  readonly ipHashSalt: string;
  /** `GENERATE_DAILY_CAP`. */
  readonly dailyCap: number;
}

type Attempt = { readonly ok: true; readonly pack: QuestionPack } | { readonly ok: false; readonly errors: ValidationError[]; readonly turn: ModelTurn };

function finalizeAndValidate(turn: ModelTurn, input: GenerateInput): Attempt {
  const result = validatePack(finalizePack(turn.input, input));
  return result.ok ? { ok: true, pack: result.pack } : { ok: false, errors: result.errors, turn };
}

/**
 * @param deps Model, database, clock and settings.
 * @returns A Web handler for `POST /api/generate`.
 */
export function createGenerateHandler(deps: GenerateDeps): (request: Request) => Promise<Response> {
  return async function handleGenerate(request) {
    const body = await readJsonBody(request, MAX_GENERATE_BODY_BYTES);
    if (!body.ok) return body.response;

    const parsed = parseGenerateInput(body.value);
    if (!parsed.ok) return errorResponse('bad_request', 'Please check the form and try again.', { details: parsed.errors });
    const input = parsed.input;

    // Limits come first, so a refused call costs no model credit. A database failure is a refusal too.
    const now = deps.now();
    const hash = await clientHash(clientIp(request.headers), deps.ipHashSalt);
    let decision;
    try {
      decision = await checkGenerate(deps.db, { clientHash: hash, now, dailyCap: deps.dailyCap });
    } catch {
      console.error('Rate limit check failed');
      return errorResponse('upstream_unavailable', 'The spirits are resting. Please try again in a few minutes.');
    }
    if (!decision.allowed) {
      return decision.scope === 'client'
        ? errorResponse('rate_limited', 'That is five lessons this hour. Come back a little later.', {
            retryAfterSeconds: decision.retryAfterSeconds,
          })
        : errorResponse('daily_cap', 'The lesson ghosts are out of energy for today. Please try again tomorrow.', {
            retryAfterSeconds: decision.retryAfterSeconds,
          });
    }
    // Housekeeping. A failure here must never block a teacher.
    await purgeExpired(deps.db, now).catch(() => undefined);

    const parts = buildGenerateRequest(input);
    try {
      const first = finalizeAndValidate(await deps.model.generate({ parts }), input);
      if (first.ok) return jsonResponse(200, { pack: first.pack, repaired: false });

      // One repair try: send the validator errors back, then stop.
      const repairMessage = buildRepairMessage(first.errors);
      const second = finalizeAndValidate(await deps.model.generate({ parts, previous: { turn: first.turn, repairMessage } }), input);
      if (second.ok) return jsonResponse(200, { pack: second.pack, repaired: true });

      return errorResponse('generation_failed', 'The spirits could not write a fair set of questions this time. Please try again.', {
        details: second.errors.slice(0, MAX_DETAILS).map((error) => error.message),
      });
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) console.error('Generate failed unexpectedly');
      return errorResponse('upstream_unavailable', 'The spirits are not answering right now. Please try again in a minute.');
    }
  };
}
