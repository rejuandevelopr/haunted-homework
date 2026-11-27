# API (`@hlk/api`)

Vercel functions on Neon Postgres. They know nothing about Hollowmere: any app can use them.

| Call | Body | Answer |
|---|---|---|
| `POST /api/generate` | `{ topic, gradeBand, count, notes?, source: { title, url } }` (count 8 to 15, notes up to 4,000 characters, url must be https) | `200 { pack, repaired }`. Nothing is stored. |
| `POST /api/pack` | `{ pack }` (up to 200 KB) | `201 { id }` |
| `GET /api/pack/:id` | none | `200` the pack, or `404`. Readable from any site, cacheable. |
| `POST /api/tts` | `{ packId, questionId, kind, position? }` (see below) | `200` `audio/mpeg` (header `x-tts-cache: hit` or `miss`), or an error. |

Errors are always `{ error: { code, message, details? } }` with the codes `bad_request`, `invalid_pack`, `rate_limited`, `daily_cap`, `generation_failed`, `upstream_unavailable` and `not_found`. A `POST` body must be `application/json`, or it gets 415.

Every pack passes the kit's `validatePack` on the way in (generate and save), and an app must validate again before play. Limits: 5 generations and 20 saves per client per hour, plus the daily cap. A client is an HMAC of the IP with `IP_HASH_SALT`. The IP itself is never stored or logged.

## Settings (environment variables)

| Name | Needed by | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | generate | Server only. |
| `ANTHROPIC_MODEL` | generate | Optional. Default `claude-haiku-5-5`. |
| `DATABASE_URL` | all | Neon, pooled (host has `-pooler`). Production branch in Vercel Production, `dev` branch in Preview. |
| `DATABASE_URL_UNPOOLED` | migrations only | Neon, direct. Not set in Vercel. |
| `IP_HASH_SALT` | generate, save | Long random secret. Changing it resets every client's limit. |
| `GENERATE_DAILY_CAP` | generate | Whole number per UTC day. `0` turns generation off. |
| `ELEVENLABS_API_KEY` | tts | Server only. Never logged, never sent to the browser. |
| `ELEVENLABS_VOICE_MORTIMER` | tts | The ElevenLabs voice id (letters and digits). Part of the cache key, so changing it makes new clips. |
| `TTS_DAILY_CHAR_CAP` | tts | Whole number of characters per UTC day sent to ElevenLabs, for all clients. `0` turns new clips off. Cached lines are still served. |

`.env.example` lists them. Locally, `neon checkout dev` writes the database lines into the git-ignored `.env.local`.

## Database

`_db/001_init.sql` creates `packs` and `rate_limits`. `_db/002_tts_cache.sql` creates `tts_cache` (`key` text primary key, `audio` bytea, `created_at`). Run them on a branch with `npm run db:migrate --workspace @hlk/api` (it reads `.env.local`, prints only the host name). Try a change on the `dev` branch first.

## Voice: `POST /api/tts`

Mortimer's live voice in Hollowmere. The body never holds text, so the endpoint can only speak our own lesson content.

```json
{ "packId": "showcase-fractions", "questionId": "q3", "kind": "question", "position": "first" }
```

| Field | Values |
|---|---|
| `packId` | A bundled lesson name (`showcase-fractions`, `solar-system`, `ancient-egypt`) or a saved pack id (10 letters and digits). |
| `questionId` | The `id` of a question in that pack. |
| `kind` | `question`, `correct` or `wrong`. Nothing else is accepted. |
| `position` | Only with `kind: "question"`: `first`, `next` (default) or `final`. It picks the intro. |

Any other field, or a value outside these, gets `400 bad_request`. The server finds the pack (the kit for a bundled one, Neon for a saved one), checks it with `validatePack`, and builds the sentence:

- `question`: "First question." (or "Next question." or "Final question.") and the question text, as one clip.
- `correct`: "That's right!"
- `wrong`: "Not quite. The right answer is *the right answer*."

The clip is looked up in `tts_cache` by the SHA-256 of the voice id and the text. A hit is returned as is. A miss calls ElevenLabs (`eleven_flash_v2_5`, MP3 44.1 kHz 64 kbps, no effects), stores the clip and returns it, so each unique line is generated once.

Protection: 120 requests per client per hour (the same salted IP hash as the other routes; cached clips count too), and `TTS_DAILY_CHAR_CAP` characters per UTC day for new clips. Over a limit the answer is `429` with `rate_limited` or `daily_cap` and a `Retry-After` header. If ElevenLabs or the database fails the answer is `503 upstream_unavailable`. The game treats every error as "no voice" and carries on with subtitles.

## Build step: do not edit `generate.js`, `tts.js` or `pack/*.js`

Vercel runs each file in `api/` with plain Node, which needs a file extension on every relative import. So esbuild bundles each route from `_routes/` into one JavaScript file: `generate.js`, `tts.js`, `pack/index.js` and `pack/[id].js`. They are generated and committed.

After changing anything in `_lib`, `_routes` or `kit/src`, run `npm run build --workspace @hlk/api` and commit the result. `_lib/bundle.test.ts` fails when they are out of date, and it loads each bundle in a plain Node process.

## Using a pack from another app

```ts
import { validatePack } from '@hlk/kit';

const id = new URLSearchParams(location.search).get('pack');
const response = await fetch(`https://haunted-homework.vercel.app/api/pack/${encodeURIComponent(id ?? '')}`);
const result = validatePack(await response.json());
if (!result.ok) throw new Error('Not a valid lesson');
// result.pack is ready to play (see @hlk/kit createSession).
```

## Checking a deployed site

`node api/_build/live-check.ts https://haunted-homework.vercel.app flow` makes one real Claude call, saves the lesson, loads it back and opens the pages. `... limit 1` keeps asking until it gets the 429. Each unrefused generate call costs a little money. The script reads and prints no secret.
