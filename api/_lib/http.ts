/**
 * Small helpers for JSON responses and request bodies. Every error has the same shape:
 * `{ "error": { "code", "message", "details"? } }`. No CORS headers are set here on purpose:
 * POST endpoints are for same origin pages only (a cross origin page must not spend generation credit).
 */

/** Machine readable error names. Apps may switch on these. */
export type ErrorCode =
  | 'bad_request'
  | 'invalid_pack'
  | 'rate_limited'
  | 'daily_cap'
  | 'generation_failed'
  | 'upstream_unavailable'
  | 'not_found';

/** Default HTTP status for each error code. */
export const STATUS_BY_CODE: Readonly<Record<ErrorCode, number>> = {
  bad_request: 400,
  invalid_pack: 422,
  rate_limited: 429,
  daily_cap: 429,
  generation_failed: 422,
  upstream_unavailable: 503,
  not_found: 404,
};

const BASE_HEADERS: Readonly<Record<string, string>> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

/**
 * @param status HTTP status.
 * @param body Anything JSON serialisable.
 * @param headers Extra headers. They win over the defaults.
 */
export function jsonResponse(status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, ...headers } });
}

/** Extra options for an error response. */
export interface ErrorOptions {
  /** Readable problems, for example validator messages. */
  readonly details?: readonly string[];
  /** Adds a `Retry-After` header. */
  readonly retryAfterSeconds?: number;
  /** Replaces the default status of the code (for example 413 for a body that is too big). */
  readonly status?: number;
}

/**
 * @param code Error name.
 * @param message One kind sentence a teacher can read.
 * @param options Details, `Retry-After` and a status override.
 */
export function errorResponse(code: ErrorCode, message: string, options: ErrorOptions = {}): Response {
  const error: { code: ErrorCode; message: string; details?: readonly string[] } = { code, message };
  if (options.details !== undefined && options.details.length > 0) error.details = options.details;
  const headers: Record<string, string> = {};
  if (options.retryAfterSeconds !== undefined) headers['retry-after'] = String(Math.max(1, Math.ceil(options.retryAfterSeconds)));
  return jsonResponse(options.status ?? STATUS_BY_CODE[code], { error }, headers);
}

/** Result of reading a JSON body: the value, or the response to send back. */
export type BodyResult = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly response: Response };

/**
 * Reads a JSON request body. The request must say `application/json`: a cross origin page can send
 * `text/plain` without a CORS preflight, so refusing it keeps other sites from calling the API.
 *
 * @param request The incoming request.
 * @param maxBytes Largest body accepted. A bigger one gets 413.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<BodyResult> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!/^application\/json\s*(;|$)/i.test(contentType)) {
    return { ok: false, response: errorResponse('bad_request', 'Send the request as JSON.', { status: 415 }) };
  }
  const tooBig = errorResponse('bad_request', 'That request is too big.', { status: 413 });
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, response: tooBig };

  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, response: errorResponse('bad_request', 'The request could not be read.') };
  }
  if (new TextEncoder().encode(text).length > maxBytes) return { ok: false, response: tooBig };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, response: errorResponse('bad_request', 'The request is not valid JSON.') };
  }
}
