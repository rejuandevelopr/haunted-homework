/**
 * POST /api/tts: Mortimer's voice for one line of a lesson. The body names a pack, a question and what to say:
 * `{ packId, questionId, kind: "question" | "correct" | "wrong", position?: "first" | "next" | "final" }`. It never
 * carries text. The server finds the question itself (a bundled pack in the kit, or a saved pack in Neon), builds
 * the sentence, and answers with MP3 audio. Each unique line is made by ElevenLabs once and kept in `tts_cache`.
 * The handler is a factory so tests can pass a fake speaker and a fake database.
 */
import { bundledPackJson, isBundledName, validatePack, type Question, type QuestionPack } from '@hlk/kit';
import { clientHash, clientIp } from './clientKey';
import type { Db } from './db';
import { SpeechUnavailableError, type Speaker } from './elevenlabs';
import { errorResponse, readJsonBody } from './http';
import { PACK_ID_PATTERN } from './packHandlers';
import { checkTts, reserveTtsChars } from './rateLimit';
import { TTS_KINDS, TTS_POSITIONS, buildSpeech, type TtsKind, type TtsPosition } from './ttsText';

/** Largest request body, in bytes. The four fields are tiny. */
export const MAX_TTS_BODY_BYTES = 1_000;
/** Longest question id accepted. Ids come from packs and are only compared, never used as text. */
const MAX_QUESTION_ID_LENGTH = 100;

/** What the handler needs. */
export interface TtsDeps {
  readonly speaker: Speaker;
  readonly db: Db;
  readonly now: () => Date;
  readonly ipHashSalt: string;
  /** `ELEVENLABS_VOICE_MORTIMER`. Part of the cache key, so another voice never plays an old clip. */
  readonly voiceId: string;
  /** `TTS_DAILY_CHAR_CAP`. */
  readonly dailyCharCap: number;
}

/** A request that passed the shape check. */
export interface TtsRequest {
  readonly packId: string;
  readonly questionId: string;
  readonly kind: TtsKind;
  readonly position: TtsPosition;
}

const ALLOWED_KEYS = new Set(['packId', 'questionId', 'kind', 'position']);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks a request body. Only these fields are accepted, with these values: anything else, free text included,
 * is refused. `position` is only for `kind: "question"` and means `next` when left out.
 *
 * @param value The parsed JSON body.
 * @returns The request, or one readable problem.
 */
export function parseTtsRequest(value: unknown): { ok: true; request: TtsRequest } | { ok: false; problem: string } {
  if (!isPlainObject(value)) return { ok: false, problem: 'Send { packId, questionId, kind }.' };
  const extra = Object.keys(value).find((key) => !ALLOWED_KEYS.has(key));
  if (extra !== undefined) return { ok: false, problem: 'Only packId, questionId and kind are accepted.' };

  const { packId, questionId, kind, position } = value;
  if (typeof packId !== 'string' || !(isBundledName(packId) || PACK_ID_PATTERN.test(packId))) {
    return { ok: false, problem: 'packId is not a lesson id.' };
  }
  if (typeof questionId !== 'string' || questionId === '' || questionId.length > MAX_QUESTION_ID_LENGTH) {
    return { ok: false, problem: 'questionId is not a question id.' };
  }
  if (typeof kind !== 'string' || !(TTS_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, problem: 'kind must be question, correct or wrong.' };
  }
  if (position !== undefined) {
    if (kind !== 'question') return { ok: false, problem: 'position is only for kind question.' };
    if (typeof position !== 'string' || !(TTS_POSITIONS as readonly string[]).includes(position)) {
      return { ok: false, problem: 'position must be first, next or final.' };
    }
  }
  return {
    ok: true,
    request: { packId, questionId, kind: kind as TtsKind, position: (position as TtsPosition | undefined) ?? 'next' },
  };
}

/** Bundled packs never change while the function runs, so each is validated once. */
const bundledCache = new Map<string, QuestionPack | null>();

function bundledPack(name: string): QuestionPack | null {
  if (!bundledCache.has(name)) {
    const result = validatePack(bundledPackJson(name as Parameters<typeof bundledPackJson>[0]));
    bundledCache.set(name, result.ok ? result.pack : null);
  }
  return bundledCache.get(name) ?? null;
}

/** Finds a pack: a bundled one in the kit, or a saved one in Neon. Both pass `validatePack`. Null when there is none. */
async function findPack(db: Db, packId: string): Promise<QuestionPack | null> {
  if (isBundledName(packId)) return bundledPack(packId);
  const rows = await db.query('SELECT pack FROM packs WHERE id = $1', [packId]);
  const stored = rows[0]?.pack;
  if (stored === undefined) return null;
  const result = validatePack(stored);
  return result.ok ? result.pack : null;
}

/** SHA-256 of the voice id and the text, as lowercase hex. A newline keeps the two parts apart. */
async function cacheKey(voiceId: string, text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${voiceId}\n${text}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function audioResponse(bytes: Uint8Array<ArrayBuffer>, cache: 'hit' | 'miss'): Response {
  return new Response(bytes, {
    status: 200,
    headers: {
      'content-type': 'audio/mpeg',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-tts-cache': cache,
    },
  });
}

const unavailable = (): Response => errorResponse('upstream_unavailable', 'The spirits are quiet right now.');

/**
 * @param deps Speaker, database, clock and settings.
 * @returns A Web handler for `POST /api/tts`.
 */
export function createTtsHandler(deps: TtsDeps): (request: Request) => Promise<Response> {
  return async function handleTts(request) {
    const body = await readJsonBody(request, MAX_TTS_BODY_BYTES);
    if (!body.ok) return body.response;
    const parsed = parseTtsRequest(body.value);
    if (!parsed.ok) return errorResponse('bad_request', 'That is not a voice request.', { details: [parsed.problem] });
    const { packId, questionId, kind, position } = parsed.request;

    // The per client limit comes first and counts every request, cached or not. A database failure is a refusal.
    const now = deps.now();
    try {
      const decision = await checkTts(deps.db, { clientHash: await clientHash(clientIp(request.headers), deps.ipHashSalt), now });
      if (!decision.allowed) {
        return errorResponse('rate_limited', 'Mortimer needs to rest his voice. The subtitles keep going.', {
          retryAfterSeconds: decision.retryAfterSeconds,
        });
      }
    } catch {
      console.error('Voice rate limit check failed');
      return unavailable();
    }

    try {
      const pack = await findPack(deps.db, packId);
      const question: Question | undefined = pack?.questions.find((candidate) => candidate.id === questionId);
      if (question === undefined) return errorResponse('not_found', 'No such question.');
      const text = buildSpeech(question, kind, position);
      if (text === null) return errorResponse('bad_request', 'That line cannot be read aloud.', { status: 422 });

      const key = await cacheKey(deps.voiceId, text);
      const hit = await deps.db.query('SELECT encode(audio, \'base64\') AS audio FROM tts_cache WHERE key = $1', [key]);
      const cached = hit[0]?.audio;
      if (typeof cached === 'string' && cached !== '') return audioResponse(new Uint8Array(Buffer.from(cached, 'base64')), 'hit');

      // A miss costs ElevenLabs credit, so the daily character budget is spent before the call.
      const budget = await reserveTtsChars(deps.db, { chars: text.length, now, dailyCharCap: deps.dailyCharCap });
      if (!budget.allowed) {
        return errorResponse('daily_cap', 'Mortimer has used his voice for today. The subtitles keep going.', {
          retryAfterSeconds: budget.retryAfterSeconds,
        });
      }

      const audio = await deps.speaker.speak(text);
      // Keeping the clip is a saving, not a need: if it fails, the player still hears the line.
      await deps.db
        .query("INSERT INTO tts_cache (key, audio) VALUES ($1, decode($2, 'base64')) ON CONFLICT (key) DO NOTHING", [
          key,
          Buffer.from(audio).toString('base64'),
        ])
        .catch(() => console.error('Keeping a voice clip failed'));
      return audioResponse(audio, 'miss');
    } catch (error) {
      console.error(error instanceof SpeechUnavailableError ? error.message : 'Voice request failed');
      return unavailable();
    }
  };
}
