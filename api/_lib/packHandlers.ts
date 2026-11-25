/**
 * POST /api/pack (save) and GET /api/pack/:id (load). Nothing here knows which app will play the pack.
 * Handlers are factories so tests can pass a fake database.
 */
import { isPlainHttpsUrl, validatePack, type QuestionPack } from '@hlk/kit';
import { clientHash, clientIp } from './clientKey';
import type { Db } from './db';
import { errorResponse, jsonResponse, readJsonBody } from './http';
import { checkSave } from './rateLimit';

/** Largest save request body, in bytes. */
export const MAX_PACK_BODY_BYTES = 200_000;
/** A pack id is exactly 10 letters or digits. It never holds a hyphen, so it cannot equal a bundled pack name. */
export const PACK_ID_PATTERN = /^[A-Za-z0-9]{10}$/;
/** Most validator messages sent back to the caller. */
const MAX_DETAILS = 20;
const ID_LENGTH = 10;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** Bytes at or above this value are skipped, so every letter and digit is equally likely (62 * 4 = 248). */
const BYTE_LIMIT = 248;

/**
 * Makes a random pack id from letters and digits. About 59 bits of randomness: hard to guess, short to share.
 *
 * @param fill Fills a byte array with random values. Tests pass a fixed one.
 */
export function generatePackId(
  fill: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (bytes) => crypto.getRandomValues(bytes),
): string {
  let id = '';
  while (id.length < ID_LENGTH) {
    for (const byte of fill(new Uint8Array(16))) {
      if (byte < BYTE_LIMIT && id.length < ID_LENGTH) id += ALPHABET[byte % ALPHABET.length];
    }
  }
  return id;
}

/** What the save handler needs. */
export interface SaveDeps {
  readonly db: Db;
  readonly now: () => Date;
  readonly ipHashSalt: string;
  /** Makes pack ids. Defaults to `generatePackId`. */
  readonly newId?: () => string;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Checks everything about a pack that decides whether it may be stored. Returns messages, empty when fine. */
function storageProblems(raw: unknown): { ok: true; pack: QuestionPack } | { ok: false; messages: string[] } {
  const result = validatePack(raw);
  if (!result.ok) return { ok: false, messages: result.errors.slice(0, MAX_DETAILS).map((error) => error.message) };
  const badSource = result.pack.sources.find((source) => !isPlainHttpsUrl(source.url));
  if (badSource) return { ok: false, messages: [`The source "${badSource.title}" needs a link that starts with https://`] };
  return { ok: true, pack: result.pack };
}

/**
 * @param deps Database, clock, salt and optional id maker.
 * @returns A Web handler for `POST /api/pack`. Body: `{ "pack": ... }`. Answer: `201 { "id" }`.
 */
export function createSaveHandler(deps: SaveDeps): (request: Request) => Promise<Response> {
  const newId = deps.newId ?? generatePackId;
  return async function handleSave(request) {
    const body = await readJsonBody(request, MAX_PACK_BODY_BYTES);
    if (!body.ok) return body.response;
    if (!isPlainObject(body.value) || !isPlainObject(body.value.pack)) {
      return errorResponse('bad_request', 'Send the lesson as { "pack": ... }.');
    }

    // Never store anything the validator would refuse. Refused packs are free: they use no save slot.
    const checked = storageProblems(body.value.pack);
    if (!checked.ok) {
      return errorResponse('invalid_pack', 'This lesson did not pass the fairness check, so it was not saved.', { details: checked.messages });
    }

    try {
      const decision = await checkSave(deps.db, { clientHash: await clientHash(clientIp(request.headers), deps.ipHashSalt), now: deps.now() });
      if (!decision.allowed) {
        return errorResponse('rate_limited', 'That is a lot of lessons this hour. Please come back a little later.', {
          retryAfterSeconds: decision.retryAfterSeconds,
        });
      }
      // A clash with an existing id is very unlikely. Try a second id once, then give up.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const id = newId();
        const stored = { ...checked.pack, id };
        const rows = await deps.db.query('INSERT INTO packs (id, pack) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id', [
          id,
          JSON.stringify(stored),
        ]);
        if (rows.length > 0) return jsonResponse(201, { id });
      }
    } catch {
      console.error('Saving a pack failed');
    }
    return errorResponse('upstream_unavailable', 'The spirits could not keep this lesson. Please try again in a minute.');
  };
}

/** What the load handler needs. */
export interface LoadDeps {
  readonly db: Db;
}

/** The last non empty part of the request path, decoded. Empty when there is none. */
function lastPathPart(url: string): string {
  const part = new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '';
  try {
    return decodeURIComponent(part);
  } catch {
    return '';
  }
}

/**
 * @param deps Database.
 * @returns A Web handler for `GET /api/pack/:id`. Any website may read a pack: it is public by link, and
 *   a saved pack never changes, so it can be cached.
 */
export function createLoadHandler(deps: LoadDeps): (request: Request) => Promise<Response> {
  return async function handleLoad(request) {
    const id = lastPathPart(request.url);
    // The id is checked before it reaches the database.
    if (!PACK_ID_PATTERN.test(id)) return errorResponse('not_found', 'No lesson was found for this link.');
    try {
      const rows = await deps.db.query('SELECT pack FROM packs WHERE id = $1', [id]);
      const pack = rows[0]?.pack;
      if (pack === undefined) return errorResponse('not_found', 'No lesson was found for this link.');
      return jsonResponse(200, pack, {
        'cache-control': 'public, max-age=300, s-maxage=86400',
        'access-control-allow-origin': '*',
      });
    } catch {
      console.error('Loading a pack failed');
      return errorResponse('upstream_unavailable', 'The spirits could not fetch this lesson. Please try again in a minute.');
    }
  };
}
