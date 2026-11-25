# API (`@hlk/api`)

Vercel functions on Neon Postgres. They know nothing about Hollowmere: any app can use them.

| Call | Body | Answer |
|---|---|---|
| `POST /api/generate` | `{ topic, gradeBand, count, notes?, source: { title, url } }` (count 8 to 15, notes up to 4,000 characters, url must be https) | `200 { pack, repaired }`. Nothing is stored. |
| `POST /api/pack` | `{ pack }` (up to 200 KB) | `201 { id }` |
| `GET /api/pack/:id` | none | `200` the pack, or `404`. Readable from any site, cacheable. |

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

`.env.example` lists them. Locally, `neon checkout dev` writes the database lines into the git-ignored `.env.local`.

## Database

`_db/001_init.sql` creates `packs` and `rate_limits`. Run it on a branch with `npm run db:migrate --workspace @hlk/api` (it reads `.env.local`, prints only the host name). Try a change on the `dev` branch first.

## Build step: do not edit `generate.js` or `pack/*.js`

Vercel runs each file in `api/` with plain Node, which needs a file extension on every relative import. So esbuild bundles each route from `_routes/` into one JavaScript file: `generate.js`, `pack/index.js` and `pack/[id].js`. They are generated and committed.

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
