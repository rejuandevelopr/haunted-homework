# Requirements: Lesson Studio Backend

## Goal
A teacher turns any topic into a playable lesson pack in under a minute and shares it with a link and a QR code. Packs work in both apps (Hollowmere now, The Séance Tutor later), so the API and the pack format are not Hollowmere specific. Nothing in `/api` or `/kit` mentions Hollowmere.

## Decisions that differ from the steering docs
These follow the request that created this spec. `game-design.md` and `tech.md` are not edited until the user approves (see design.md, "Deviations").
- Studio lives at `/studio` inside the Hollowmere app, not in `apps/studio`.
- Question count is 8 to 15, not 6 to 15, because `validatePack` already requires at least 8 questions.
- The teacher must give one source (title and https url). `game-design.md` leaves sources optional.
- The title screen gets a third button, "Choose a lesson".
- A failed remote pack no longer shows the error screen (Hollowmere Req 3.5). It opens the lesson picker.

All of the above were approved by the user, and `game-design.md`, `tech.md`, `product.md` and Hollowmere requirement 3.5 were updated to match (task 11). Two more decisions:
- There is no Studio landing page. `/` is the game, and the Studio is reached from "Make your own lesson" in the lesson picker.
- Edit and Regenerate on the review cards, the report view and stored reports are after v1.

## Glossary
- **Bundled pack**: a pack JSON file shipped inside the Hollowmere app. Its name is the file name without `.json`.
- **Pack id**: 10 random letters and digits, made by the API. It never contains a hyphen, so it cannot equal a bundled name.
- **Generate**: ask Claude for a pack and validate it. Nothing is stored.
- **Save**: store a validated pack and return its id.

## 1. Bundled packs [MUST]
- Hollowmere SHALL bundle three packs: `showcase-fractions` (existing), `solar-system` and `ancient-egypt`.
- The two new packs SHALL have 12 questions each, with at least 3 of the 4 question types, a kind explanation on every question, distractor reasons on every wrong option, and at least 2 difficulty levels.
- Each new pack SHALL list at least one real source with title, https url and license (for example OpenStax, CC BY 4.0, or NASA). Every fact SHALL be checkable in that source.
- All three SHALL pass `validatePack` in a test.

## 2. Lesson picker and pack URLs [MUST]
- The Hollowmere title screen SHALL have a "Choose a lesson" button that opens a menu with the three bundled lessons (title, subject, grade band, question count) and a "Make your own" link to `/studio/`.
- Choosing a lesson SHALL reload the game with `?pack=<bundled name>`.
- `?pack=<value>` SHALL resolve a bundled name first, then a pack id (loaded from `GET /api/pack/:id`), then a bad id. With no `pack` parameter the showcase pack loads, as today.
- IF a remote pack fails to load or fails `validatePack`, THEN the game SHALL start on the showcase pack with the picker open and a friendly one line message above it. The raw validator messages SHALL go to the console only.
- The picker SHALL work with no network and no API.

## 3. Generate endpoint [MUST]
- `POST /api/generate` SHALL accept JSON: `topic` (1 to 120 characters), `gradeBand` (`3-4`, `5-6` or `7-8`), `count` (8 to 15), `notes` (optional, at most 4,000 characters) and `source` (REQUIRED: `title` up to 160 characters and an `https` `url`).
- It SHALL call the Claude API from the server with the model from `ANTHROPIC_MODEL` (default `claude-haiku-5-5`), forced to return the pack through one tool whose input schema comes from the kit's `toJsonSchema()`.
- It SHALL run `validatePack` on the result. IF that fails, it SHALL send the validator errors back to Claude once. IF the second result also fails, it SHALL return `422` with the readable errors.
- The returned pack's `sources` SHALL be exactly the teacher's source, with the license "Cited by the teacher". The server sets this and drops any source the model wrote, so a citation is never invented.
- It SHALL return `{ pack, repaired }`. It SHALL NOT store anything.
- Claude calls SHALL have a 25 second timeout and no automatic retry, so one request stays under 60 seconds.

## 4. Save and load endpoints [MUST]
- `POST /api/pack` SHALL accept `{ pack }` of at most 200 KB, run `validatePack` again, require https source urls, store the pack under a new id and return `{ id }`. A pack that fails SHALL get `422` and be stored nowhere.
- `GET /api/pack/:id` SHALL return the stored pack, or `404`. An id that does not match `^[A-Za-z0-9]{10}$` SHALL get `404` with no database query.
- A stored pack never changes. `GET` SHALL send `Cache-Control: public, max-age=300, s-maxage=86400` and `Access-Control-Allow-Origin: *` so any app can read it.
- Errors SHALL use one shape: `{ error: { code, message } }` with codes `bad_request`, `invalid_pack` (save failed validation, 422), `rate_limited`, `daily_cap`, `generation_failed`, `upstream_unavailable`, `not_found`.
- JSON `POST` bodies SHALL need `Content-Type: application/json` (else 415), so another site cannot trigger a call with a form post. A body over its limit SHALL get 413.

## 5. Database [MUST]
- The database SHALL be Neon Postgres, reached with the Neon serverless driver and `DATABASE_URL` (pooled).
- Table `packs`: `id text primary key`, `pack jsonb not null`, `created_at timestamptz not null default now()`.
- Table `rate_limits`: `key text primary key`, `count integer not null`, `expires_at timestamptz not null`.
- The schema SHALL be a SQL migration file in the repo. It SHALL be tried on a Neon dev branch before the production branch (Neon branch-first flow).
- No accounts and no student data SHALL be stored. Reports are out of scope.

## 6. Rate limits and kill switch [MUST]
- `POST /api/generate` SHALL allow 5 calls per client per hour. The client key SHALL be `SHA-256(IP_HASH_SALT + ip)`. The raw IP SHALL never be stored or logged.
- A global daily cap from `GENERATE_DAILY_CAP` SHALL stop all generation for the rest of the UTC day. A value of `0` turns generation off.
- Both limits SHALL be checked and counted in one atomic SQL statement each, before Claude is called. IF the database is unreachable, generation SHALL fail closed with `upstream_unavailable`.
- `POST /api/pack` SHALL allow 20 saves per client per hour with the same mechanism.
- A limited call SHALL get `429` with `Retry-After` and a kind message.

## 7. Security and app neutrality [MUST]
- `ANTHROPIC_API_KEY`, `DATABASE_URL`, `IP_HASH_SALT` and `GENERATE_DAILY_CAP` SHALL be read from the environment only. `.env.example` SHALL list them (and `ANTHROPIC_MODEL`) with no real values. No key SHALL reach the browser bundle.
- Teacher notes and topic are untrusted. The prompt SHALL put them inside a marked data block and tell the model to ignore instructions inside it. The output is trusted only after `validatePack`.
- Source urls SHALL be `https` only, in `generate` and in `save`. Apps SHALL render pack text with `textContent` and links with `rel="noopener noreferrer"`.
- `POST` endpoints SHALL send no CORS headers, so only same origin pages can spend generation credit.
- `/api` and `/kit` SHALL contain no Hollowmere specific names, urls or game rules. Prompt building SHALL live in the kit (`kit/src/builder`, pure, no network).

## 8. Studio page: form, generate, preview [MUST]
- `/studio/` SHALL be a separate Vite entry in the Hollowmere app. It SHALL NOT load Three.js. It SHALL use the kit palette tokens and the same fonts.
- The form SHALL have: topic, grade band, number of questions (8 to 15), source title, source url, optional notes with a character counter (4,000). The "Summon the questions" button SHALL be disabled until the form is valid, and SHALL explain why.
- While waiting, it SHALL show candles and one honest status line ("Writing questions"). It SHALL NOT show fake progress steps.
- On success it SHALL list every question as a card: type, difficulty, the prompt, the options or answer with the correct one marked by text and a shape (not by color alone), the explanation, and a "validated" badge. Sources SHALL be listed at the bottom.
- The teacher SHALL be able to delete a question. Delete SHALL be disabled when the pack would drop below 8 questions. The Studio SHALL run the kit `validatePack` before enabling Save.
- Each error code SHALL map to a friendly message, with a "Try again" button that keeps the form values.

## 9. Studio page: save and share [MUST]
- "Save" SHALL call `POST /api/pack`, then show the share screen with: a copyable link `<origin>/?pack=<id>`, a QR code of that link, and a "Play now" button.
- The share screen SHALL show a "Play in Séance Tutor" button only when `VITE_SEANCE_URL` is set, using the same `?pack=<id>` rule as the Results screen.
- The QR code SHALL be drawn in the browser. No link SHALL be sent to a third party.
- Everything SHALL work with the keyboard. Buttons and form fields SHALL have visible focus and labels.

## 10. Tests [MUST]
- Unit tests SHALL mock the Claude client and the database. No test SHALL use the network.
- Unit tests SHALL cover: input validation, prompt building, repair once then fail, rate limit and daily cap edges (4th, 5th and 6th call, cap 0), save and load, bad ids, picker and `?pack` resolution, Studio form rules.
- One property test (fast-check, at least 100 runs) SHALL show that any body the save handler accepts, and so stores, passes `validatePack`, and any body it rejects is not stored.
- Types SHALL pass and all existing tests SHALL still pass.
