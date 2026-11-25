// The only Studio code that calls `fetch`. It talks to POST /api/generate and checks what comes back with
// the kit validator, so a broken answer never reaches the preview.
import { validatePack, type GenerateInput, type QuestionPack } from '@hlk/kit';
import { failureFor, isFailureCode, type FailureCode, type StudioFailure } from './failures';

/** Longest wait for a lesson, in milliseconds. The server stops after about 50 seconds. */
export const GENERATE_TIMEOUT_MS = 65_000;

/** What `requestGenerate` gives back. */
export type GenerateOutcome =
  | { readonly ok: true; readonly pack: QuestionPack; readonly repaired: boolean }
  | { readonly ok: false; readonly failure: StudioFailure };

/** The API address, `VITE_API_BASE` or `/api`, without a trailing slash. */
export function apiBase(): string {
  return String(import.meta.env.VITE_API_BASE ?? '/api').replace(/\/+$/, '');
}

const fail = (code: FailureCode, details: readonly string[] = [], retryAfterSeconds?: number): GenerateOutcome => ({
  ok: false,
  failure: failureFor(code, { details, ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}) }),
});

/** A status code the API did not name a reason for. */
function codeForStatus(status: number): FailureCode {
  if (status === 400 || status === 413 || status === 415) return 'bad_request';
  if (status === 429) return 'rate_limited';
  if (status === 422) return 'generation_failed';
  return 'upstream_unavailable';
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GENERATE_TIMEOUT_MS);
  try {
    const response = await fetchFn(`${base}/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      // Not JSON: for example the page server answering where the API is not running.
      return fail('upstream_unavailable');
    }

    if (!response.ok) {
      const error = isRecord(body) && isRecord(body.error) ? body.error : {};
      const code = isFailureCode(error.code) ? error.code : codeForStatus(response.status);
      const details = Array.isArray(error.details) ? error.details.filter((item): item is string => typeof item === 'string') : [];
      const retry = Number(response.headers.get('retry-after'));
      return fail(code, details, Number.isFinite(retry) && retry > 0 ? retry : undefined);
    }

    if (!isRecord(body)) return fail('upstream_unavailable');
    const checked = validatePack(body.pack);
    if (!checked.ok) return fail('generation_failed', checked.errors.slice(0, 20).map((error) => error.message));
    return { ok: true, pack: checked.pack, repaired: body.repaired === true };
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError' ? fail('timeout') : fail('network');
  } finally {
    clearTimeout(timer);
  }
}
