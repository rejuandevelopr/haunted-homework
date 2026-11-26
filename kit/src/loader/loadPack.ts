import type { QuestionPack } from '../schema/pack';
import { validatePack } from '../validate/validatePack';
import { bundledPackJson } from './bundled';
import type { PackRequest } from './packRequest';

/** Longest wait for a pack request, in milliseconds. */
export const PACK_TIMEOUT_MS = 8000;
/** Largest pack body accepted, in bytes (content-length) and characters (text length). */
export const MAX_PACK_BYTES = 1_000_000;

/** Why a pack could not be loaded. */
export type PackLoadFailure = 'network' | 'notFound' | 'tooLarge' | 'notJson' | 'badId' | 'invalid';

/** A validated pack (with its API id, or `null` for a bundled pack), or the reason it failed with kind messages. */
export type PackLoadResult =
  | { readonly ok: true; readonly pack: QuestionPack; readonly packId: string | null }
  | { readonly ok: false; readonly reason: PackLoadFailure; readonly messages: readonly string[] };

/** Settings for `loadPack`. */
export interface LoadPackOptions {
  /** Address of the API, without a trailing slash. Default `/api`. */
  readonly apiBase?: string;
  /** The fetch to use. Default: the global `fetch`. Tests pass a mock. */
  readonly fetchFn?: typeof fetch;
}

const MSG_NETWORK = 'The spirits could not reach this lesson.';
const MSG_NOT_FOUND = 'No lesson was found for this link.';
const MSG_TOO_LARGE = 'This lesson file could not be read. It is too big.';
const MSG_NOT_JSON = 'This lesson file could not be read.';
const MSG_BAD_ID = 'This game link looks broken.';
const MAX_ID_SHOWN = 40;

function fail(reason: PackLoadFailure, messages: readonly string[]): PackLoadResult {
  return { ok: false, reason, messages };
}

/** Runs the kit validator. Every pack, bundled or remote, passes through here. */
function validated(input: unknown, packId: string | null): PackLoadResult {
  const result = validatePack(input);
  if (result.ok) return { ok: true, pack: result.pack, packId };
  return fail(
    'invalid',
    result.errors.map((e) => e.message),
  );
}

function packUrl(id: string, apiBase: string): string {
  return `${apiBase.replace(/\/+$/, '')}/pack/${encodeURIComponent(id)}`;
}

async function loadRemote(id: string, apiBase: string, fetchFn: typeof fetch): Promise<PackLoadResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PACK_TIMEOUT_MS);
  try {
    const response = await fetchFn(packUrl(id, apiBase), {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (response.status === 404) return fail('notFound', [MSG_NOT_FOUND]);
    if (!response.ok) return fail('network', [MSG_NETWORK]);

    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_PACK_BYTES) {
      void response.body?.cancel().catch(() => undefined);
      return fail('tooLarge', [MSG_TOO_LARGE]);
    }
    const text = await response.text();
    if (text.length > MAX_PACK_BYTES) return fail('tooLarge', [MSG_TOO_LARGE]);

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return fail('notJson', [MSG_NOT_JSON]);
    }
    return validated(parsed, id);
  } catch {
    // Network failure, abort on timeout, or a body that could not be read.
    return fail('network', [MSG_NETWORK]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Loads the pack for a request. The showcase pack and the other bundled packs are JSON inside the
 * kit; a remote pack is fetched from the API. Either way the result is `ok: true` only when `validatePack`
 * accepted the pack, so nothing unvalidated reaches a session.
 *
 * @param request From `resolvePackRequest`.
 * @param options The API address and the fetch to use.
 */
export async function loadPack(request: PackRequest, options: LoadPackOptions = {}): Promise<PackLoadResult> {
  const apiBase = options.apiBase ?? '/api';
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  switch (request.kind) {
    case 'showcase':
      return validated(bundledPackJson('showcase-fractions'), null);
    case 'bundled':
      return validated(bundledPackJson(request.name), null);
    case 'badId': {
      const shown = request.raw.length > MAX_ID_SHOWN ? `${request.raw.slice(0, MAX_ID_SHOWN)}...` : request.raw;
      return fail('badId', [MSG_BAD_ID, `The pack id "${shown}" is not valid.`]);
    }
    case 'remote':
      return loadRemote(request.id, apiBase, fetchFn);
  }
}
