# Design: Lesson Studio Backend

## Flow
```
Studio form -> POST /api/generate -> Claude (tool call) -> validatePack -> [fail: repair once] -> { pack }
Studio preview (delete questions, kit validatePack) -> POST /api/pack -> validatePack -> Neon `packs` -> { id }
Share: <origin>/?pack=<id> + QR + Play now          Any app: GET /api/pack/:id -> validatePack -> play
Picker: ?pack=<bundled name> -> bundled JSON -> validatePack -> play   (no network)
```

## Dependencies (ask before adding anything else)
| Package | Where | Why |
|---|---|---|
| `@anthropic-ai/sdk` | `api` | Claude calls |
| `@neondatabase/serverless` | `api` | One shot HTTP queries. Every query here is one stateless statement, so no WebSocket and no `ws`. |
| `qrcode-generator` | `apps/hollowmere` | Small, no dependencies, draws SVG in the browser. |

`vitest`, `fast-check`, `typescript` and `@types/node` reuse the versions already in the repo. Input checks use the kit's existing `zod`.

## Files
```
kit/src/builder/        pure, no network, no DOM
  limits.ts             GENERATE_LIMITS (topic 120, notes 4000, count 8..15, grade bands, source title 160)
  input.ts              parseGenerateInput(raw) -> { ok, input } | { ok:false, errors }   (API and Studio both use it)
  prompt.ts             buildGenerateRequest(input) -> { system, user, toolName, inputSchema }
                        buildRepairMessage(errors) -> string (first 20 errors, "path: message")
  finalize.ts           finalizePack(raw, input, id?) -> sets id, gradeBand, sources (teacher's only)
api/                    Vercel functions, Web handlers: export function POST(request: Request): Promise<Response>
  generate.js           GENERATED bundle: POST /api/generate     (do not edit; from _routes/generate.ts)
  pack/index.js         GENERATED bundle: POST /api/pack         (from _routes/packSave.ts)
  pack/[id].js          GENERATED bundle: GET  /api/pack/:id     (from _routes/packLoad.ts)
  _routes/              the route sources (not routed: underscore)
  _build/bundle.ts      esbuild script: npm run build --workspace @hlk/api
  _lib/                 not routed (underscore). http.ts, clientKey.ts, rateLimit.ts, db.ts, claude.ts, handlers.ts, *.test.ts
  _db/001_init.sql      migration; _db/migrate.mjs runs it with DATABASE_URL_UNPOOLED
apps/hollowmere/
  studio/index.html     second Vite entry, no Three.js
  src/studio/           api.ts, studioModel.ts (pure state machine), form.ts, preview.ts, share.ts, studio.css
  src/content/          showcase-fractions.json, solar-system.json, ancient-egypt.json, bundled.ts (registry)
  src/rules/packRequest.ts       adds { kind: 'bundled', name }
  src/ui/screens/LessonPicker.ts  menu opened from the title screen
.env.example  vercel.json
```
Handlers are factories (`createGenerateHandler({ model, db, now, env })`). The exported `POST` wires the real Claude client and Neon. Tests pass fakes.

## API contract
| Call | Body | OK | Errors |
|---|---|---|---|
| `POST /api/generate` | `{ topic, gradeBand, count, notes?, source:{title,url} }` | `200 { pack, repaired }` | 400 `bad_request`, 429 `rate_limited` / `daily_cap`, 422 `generation_failed` (`details`: validator messages), 503 `upstream_unavailable` |
| `POST /api/pack` | `{ pack }` | `201 { id }` | 400, 422 (validator messages), 429, 503 |
| `GET /api/pack/:id` | none | `200 pack` | 404 |

## Generate
1. `parseGenerateInput`, then client key = `SHA-256(IP_HASH_SALT + ip)` (IP from `x-forwarded-for`, first value).
2. Rate limit client, then global (below). Then Claude.
3. Claude: one tool `submit_pack`, `tool_choice` forced, `input_schema = toJsonSchema()`, `max_tokens` 8000, timeout 25 s, `maxRetries` 0. The system prompt carries the learning rules from `product.md` (one correct answer, plausible distractors from common mistakes, a reason for each wrong option, kind explanations up to 200 characters, prompts up to 220, at least 2 difficulty levels, mixed types, child safe, use only the teacher's source and well known facts, never invent citations). Topic and notes go in a `<teacher_data>` block marked as data.
4. `finalizePack` sets `id`, `gradeBand` and `sources` from the input. Anything the model wrote there is dropped. Then `validatePack`.
5. On failure: second call with the same messages plus the first tool call and a `tool_result` (`is_error`) holding `buildRepairMessage`. Validate again. Still failing returns 422.

## Rate limits (table `rate_limits`)
One atomic statement per key, so there is no read then write race:
```sql
INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, 1, $2)
ON CONFLICT (key) DO UPDATE SET count = rate_limits.count + 1
RETURNING count;
```
Keys: `gen:<clientHash>:<YYYYMMDDHH>` (limit 5), `save:<clientHash>:<YYYYMMDDHH>` (limit 20), `day:<YYYY-MM-DD UTC>` (limit `GENERATE_DAILY_CAP`). The check order is client, then day. Windows are fixed, not sliding, so a client can get up to 10 calls across an hour boundary. `DELETE ... WHERE expires_at < now()` runs once per generate call. Any database error fails closed.

## Database
```sql
CREATE TABLE IF NOT EXISTS packs (id text PRIMARY KEY, pack jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL);
```
Setup follows the Neon skills (`neon`, `neon-postgres`): sign in with `neon auth`, `neon checkout dev --create` writes `DATABASE_URL` to a gitignored `.env`, the migration runs on the dev branch first with the direct (non-pooled) URL, the app uses the pooled URL. Ids come from `crypto.getRandomValues` (10 base62 characters). An insert collision retries once.

## Pack URL resolution
`resolvePackRequest`: no `pack` -> showcase. Value in the bundled registry -> `bundled`. Value matching `^[A-Za-z0-9_-]{1,64}$` -> `remote`. Otherwise `badId`. Generated ids have no hyphen, so no id can shadow a bundled name.

`boot.ts`: when a `remote` or `badId` load fails, it starts the game with the showcase pack and a `pickerNotice` message. `main.ts` hands that to the title screen, which opens the picker with the message. `ErrorScreen` stays for a broken bundled pack or a failed town build.

## Studio
`studioModel.ts` is a pure reducer: `form -> generating -> preview -> saving -> shared`, with `error` returning to the state before it (form values kept). Preview deletion keeps the pack, runs `validatePack`, and gates Save. `api.ts` is the only code that calls `fetch`, using `VITE_API_BASE` like `packLoader`. The Vite dev server can proxy `/api` to a preview deployment with `API_PROXY_TARGET`, since it does not run functions.

## Deviations from steering docs (need the user's OK before the docs change)
| Doc | Says | This spec |
|---|---|---|
| `game-design.md` §2, `tech.md` layout | Studio is `/apps/studio` | `/studio` inside the Hollowmere app |
| `game-design.md` §2 Create | 8, 12, 16 questions, subject dropdown, optional notes | 8 to 15, no subject (the model picks `subject`), required source |
| `game-design.md` §2 Generating | three status lines | one honest line, since the call is a single request |
| `game-design.md` §3 Title | Play, Settings | adds "Choose a lesson" |
| Hollowmere Req 3.5 | error screen with "Play the demo" for any failed pack | remote failures open the picker |
| Request | 6 to 15 questions | 8 to 15. Lowering the kit minimum would change `validatePack` for every app. |

## Risks
- **Kit is TypeScript source, and the API imports without file extensions.** Vercel runs each file in `api/` with Node's own ES module loader, which needs an extension on every relative import. The first preview deploy answered 500 with `ERR_MODULE_NOT_FOUND`. **Fixed:** esbuild (dev dependency, approved) bundles each route into one plain JavaScript file (`api/generate.js`, `api/pack/index.js`, `api/pack/[id].js`) from the sources in `api/_routes/`. The generated files are committed. `api/_lib/bundle.test.ts` fails if they are out of date, and loads each one in plain Node. After changing anything under `api/_lib` or `kit/src`, run `npm run build --workspace @hlk/api`.
- **Model id.** `claude-haiku-5-5` was taken from the request and Anthropic's Haiku 5.5 announcement. Task 10 confirms it with the one live call. `ANTHROPIC_MODEL` overrides it.
- **Fixed rate windows** and a shared hash salt: rotating `IP_HASH_SALT` resets everyone's limit. Acceptable for v1.
