// The only Studio code that calls `fetch`. It talks to POST /api/generate and POST /api/pack, and checks what
// comes back with the kit validator, so a broken answer never reaches the preview.
import { validatePack, type GenerateInput, type QuestionPack } from '@hlk/kit';
import { failureFor, isFailureCode, type FailureAction, type FailureCode, type StudioFailure } from './failures';

/** Longest wait for a lesson, in milliseconds. The server stops after about 50 seconds. */
export const GENERATE_TIMEOUT_MS = 65_000;
/** Longest wait for a save, in milliseconds. */
export const SAVE_TIMEOUT_MS = 20_000;

/** A pack id made by the API: exactly 10 letters or digits. */
const PACK_ID = /^[A-Za-z0-9]{10}$/;

/** What `requestGenerate` gives back. */
export type GenerateOutcome =
  | { readonly ok: true; readonly pack: QuestionPack; readonly repaired: boolean }
  | { readonly ok: false; readonly failure: StudioFailure };

/** What `savePack` gives back. */
export type SaveOutcome = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly failure: StudioFailure };

/** The API address, `VITE_API_BASE` or `/api`, without a trailing slash. */
export function apiBase(): string {
  return String(import.meta.env.VITE_API_BASE ?? '/api').replace(/\/+$/, '');
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const failed = (
  action: FailureAction,
  code: FailureCode,
  details: readonly string[] = [],
  retryAfterSeconds?: number,
): { ok: false; failure: StudioFailure } => ({
  ok: false,
  failure: failureFor(code, { details, action, ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}) }),
});

/** A status code the API did not name a reason for. */
function codeForStatus(status: number, action: FailureAction): FailureCode {
  if (status === 400 || status === 413 || status === 415) return 'bad_request';
  if (status === 429) return 'rate_limited';
  if (status === 422) return action === 'save' ? 'invalid_pack' : 'generation_failed';
  return 'upstream_unavailable';
}

type Posted = { readonly ok: true; readonly response: Response; readonly body: unknown } | { readonly ok: false; readonly code: FailureCode };

/** Sends one JSON POST with a timeout. Never throws. A body that is not JSON counts as the spirits not answering. */
async function postJson(url: string, payload: unknown, fetchFn: typeof fetch, timeoutMs: number): Promise<Posted> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    try {
      return { ok: true, response, body: await response.json() };
    } catch {
      // Not JSON: for example the page server answering where the API is not running.
      return { ok: false, code: 'upstream_unavailable' };
    }
  } catch (error) {
    return { ok: false, code: error instanceof DOMException && error.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/** Turns an error answer of the API into a failure. */
function failureFromAnswer(response: Response, body: unknown, action: FailureAction): { ok: false; failure: StudioFailure } {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const code = isFailureCode(error.code) ? error.code : codeForStatus(response.status, action);
  const details = Array.isArray(error.details) ? error.details.filter((item): item is string => typeof item === 'string') : [];
  const retry = Number(response.headers.get('retry-after'));
  return failed(action, code, details, Number.isFinite(retry) && retry > 0 ? retry : undefined);
}

/**
 * Asks the API to write a lesson. Never throws.
 *
 * @param input A checked request from `parseGenerateInput`.
 * @param fetchFn The fetch to use. Tests pass a fake.
 * @param base The API address. Tests pass one.
 */
export async function requestGenerate(
  input: GenerateInput,
  fetchFn: typeof fetch = (url, init) => fetch(url, init),
  base: string = apiBase(),
): Promise<GenerateOutcome> {
  const posted = await postJson(`${base}/generate`, input, fetchFn, GENERATE_TIMEOUT_MS);
  if (!posted.ok) return failed('generate', posted.code);
  if (!posted.response.ok) return failureFromAnswer(posted.response, posted.body, 'generate');
  if (!isRecord(posted.body)) return failed('generate', 'upstream_unavailable');
  const checked = validatePack(posted.body.pack);
  if (!checked.ok) return failed('generate', 'generation_failed', checked.errors.slice(0, 20).map((error) => error.message));
  return { ok: true, pack: checked.pack, repaired: posted.body.repaired === true };
}

/**
 * Saves a lesson and gets its id. Never throws. The lesson is checked first, so an invalid one is never sent.
 *
 * @param pack The lesson on screen.
 * @param fetchFn The fetch to use. Tests pass a fake.
 * @param base The API address. Tests pass one.
 */
export async function savePack(pack: QuestionPack, fetchFn: typeof fetch = (url, init) => fetch(url, init), base: string = apiBase()): Promise<SaveOutcome> {
  const checked = validatePack(pack);
  if (!checked.ok) return failed('save', 'invalid_pack', checked.errors.slice(0, 20).map((error) => error.message));
  const posted = await postJson(`${base}/pack`, { pack: checked.pack }, fetchFn, SAVE_TIMEOUT_MS);
  if (!posted.ok) return failed('save', posted.code);
  if (!posted.response.ok) return failureFromAnswer(posted.response, posted.body, 'save');
  const id = isRecord(posted.body) ? posted.body.id : undefined;
  // Only an id in the shape the API makes goes into a link.
  if (typeof id !== 'string' || !PACK_ID.test(id)) return failed('save', 'upstream_unavailable');
  return { ok: true, id };
}
