# Tasks: Lesson Studio Backend

## How to work through this plan

- Follow `.kiro/steering/agent-rules.md`: edit files only with the file tools, run one simple command at a time (no `;`, `&&`, pipes or loops), and run workspace commands from the repo root with `--workspace`.
- Follow `tech.md` Definition of done: types pass, tests pass, new assets in `ASSETS.md`, commit after every task.
- Tiers: MUST tasks finish by November 27, 2026 (plan.md: "AI lesson builder + api + create and share flow"). SHOULD tasks finish by November 28.
- Dependencies: only `@anthropic-ai/sdk`, `@neondatabase/serverless` and `qrcode-generator` may be added. Ask the user before adding anything else.
- Database work uses the installed Neon skills (`neon`, `neon-postgres`). Never paste a connection string into a file that is committed.

### Credit budget (plan.md: keep 10% of Kiro credits in reserve until Dec 1)
- Run only the tests of the workspace a task touched (`api`, `kit` or `apps/hollowmere`). Run the full `npm test` once, in task 10.
- No sub-agent runs and no spec re-reviews. Read only the files a task names.
- One live Claude call in the whole spec, in task 10, with the default Haiku model and `max_tokens` 8000. Every other test mocks Claude and Neon.
- Screenshots only for tasks 7, 8 and 9 (one per screen), at 1920x1080, compared with `studio-create.jpg`, `studio-review.jpg` and `title.jpg` (colors from palette tokens only).
- Stop and report instead of retrying a failing step more than twice.

### End of every task
1. `npm run test --workspace <touched workspace>`
2. `npm run typecheck --workspace <touched workspace>`
3. `git add` the changed files by name, then `git commit -m "lesson-studio-backend <n>: <title>"`

## MUST tier (by November 27, 2026)

- [x] 1. [MUST] Neon database, `api` workspace and env (Req 5, 7)
  - Load the `neon` and `neon-postgres` skills. Ask the user to run `neon auth` if the CLI is not signed in.
  - `neon checkout dev --create` for a dev branch. Write `api/_db/001_init.sql` (design "Database") and `api/_db/migrate.mjs`. Run the migration on the dev branch with the direct URL.
  - Create `api/package.json` (`@hlk/kit`, `@anthropic-ai/sdk`, `@neondatabase/serverless`), `tsconfig.json` (strict), vitest config (`_lib/**/*.test.ts`), root `vercel.json` (build, output `apps/hollowmere/dist`, `/studio` rewrite, `maxDuration` 60 for generate).
  - Write `.env.example` with `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `IP_HASH_SALT`, `GENERATE_DAILY_CAP`. Confirm `.env` stays ignored.

- [x] 2. [MUST] Kit builder: input, prompt, finalize (Req 3, 7, 10)
  - `kit/src/builder/` as in design "Files". Export from `kit/src/index.ts` with TSDoc. No network, no DOM.
  - Unit tests: every input limit (edges 7, 8, 15, 16 questions; notes 4,000 and 4,001; `http:` and `javascript:` urls rejected), prompt marks teacher data, repair message caps at 20 errors, `finalizePack` drops model sources and sets the teacher's.

- [x] 3. [MUST] API core: http, client key, rate limit, db (Req 4, 6, 7, 10)
  - `api/_lib/`: JSON and error helpers (one error shape, no CORS on POST), `clientKey` (salted SHA-256, raw IP never returned or logged), `rateLimit` (design SQL, injected `db`), `db.ts` (Neon `neon()` wrapper behind a small interface).
  - Unit tests with a fake db: 5th call passes, 6th gets 429, cap 0 blocks, day cap blocks, db error fails closed, the hash differs per salt, the raw IP appears in no query parameter.

- [x] 4. [MUST] `POST /api/generate` (Req 3, 6, 7, 10)
  - `claude.ts` (SDK, forced tool, 25 s timeout, no retry) behind a `PackModel` interface. `generate.ts` with `createGenerateHandler`.
  - Unit tests with a fake model: valid first try, invalid then repaired (`repaired: true`, second call carries the errors), invalid twice gives 422 with messages, model timeout gives 503, limited calls never reach the model, a notes field with "ignore previous instructions" is inside the data block.

- [x] 5. [MUST] `POST /api/pack` and `GET /api/pack/:id` (Req 4, 5, 10)
  - `pack/index.ts`, `pack/[id].ts`, id generation (10 base62 characters, one retry on collision), 200 KB limit, https source check.
  - Unit tests: save then load round trip with a fake db, invalid pack not stored, bad id gives 404 with no query, headers on GET.
  - **Property test** (fast-check, 100+ runs): for arbitrary mutated packs, whenever the handler stores a row, `validatePack(stored)` is ok, and whenever it rejects, nothing is stored. Tag: `// Feature: lesson-studio-backend, Property 1: stored packs always validate`.

- [x] 6. [MUST] Two bundled packs (Req 1)
  - Write `solar-system.json` and `ancient-egypt.json` in `apps/hollowmere/src/content/`: 12 questions each, at least 3 question types, explanations, distractor reasons, sources with title, https url and license (OpenStax Astronomy 2e and NASA for the solar system, OpenStax World History for Egypt). Check each fact against its source.
  - Add `bundled.ts` (registry of the three) and a test that all three pass `validatePack`, have 12 or more questions and a source each. Add rows to `ASSETS.md` for the content and its licenses.

- [x] 7. [MUST] Lesson picker, `?pack` resolution, failure fallback (Req 2) · Visual
  - Add `bundled` to `PackRequest` and `loadPack`. Add `LessonPicker.ts` and the "Choose a lesson" plank button on the title screen. Update `boot.ts` and `main.ts` for the `pickerNotice` fallback. Keep `ErrorScreen` for broken bundled packs.
  - Update the tests for `packRequest` and `packLoader` (bundled name wins, `?pack=x` still remote, API 500 and 404 start the showcase with the notice). Run `npm run check:prod --workspace apps/hollowmere`.
  - Screenshot the title with the picker open and compare with `title.jpg`.

- [x] 8. [MUST] Studio: form, generate, preview, delete (Req 8) · Visual
  - Second Vite entry `studio/index.html` (no Three.js), `studioModel.ts` reducer, `form.ts`, `preview.ts`, `api.ts`. Palette tokens and fonts from the kit. Dev proxy for `/api`.
  - Unit tests for the reducer and form rules (button disabled reasons, delete blocked at 8 questions, error keeps the form values).
  - Screenshots of the form and the preview, compared with `studio-create.jpg` and `studio-review.jpg`. Ignore the decorative sidebar and account icons (art-style.md).

- [x] 9. [MUST] Studio: save and share (Req 9) · Visual
  - `share.ts`: Save, link with copy button, QR code from `qrcode-generator` drawn as SVG, "Play now", optional Séance button from `VITE_SEANCE_URL`.
  - Unit tests: link format `<origin>/?pack=<id>`, Séance button hidden without the variable, copy failure shows the link text to copy by hand.
  - Screenshot of the share screen. Check keyboard only use from form to share.

- [x] 10. [MUST] Deploy preview and live check (Req 3, 7, 10)
  - Ask the user for the Vercel project, `ANTHROPIC_API_KEY` and the production Neon branch, and set the env vars in Vercel (never in git). Run the migration on the production branch.
  - Check the kit risk from design: the functions must import `@hlk/kit` on Vercel. If not, stop and ask about a bundling step.
  - One live run: generate an 8-question pack for "the water cycle, grade 3-4" with a real source, preview, save, open the link, load the QR link, play the first zone. Confirm the model id works, the time is under 60 seconds, and the 6th call in an hour returns 429.
  - Run the full `npm test` and `npm run typecheck` once. Check Chrome and Firefox for `/studio/` and the picker.
  - **Done, November 26, 2026** (production, https://haunted-homework.vercel.app, script `api/_build/live-check.ts`):
    - The first deploy answered 500 (`ERR_MODULE_NOT_FOUND`, extensionless imports). Fixed by bundling each route with esbuild (commit `ec90670`). The functions now load.
    - `claude-haiku-5-5` works. One generate call took 11.2 s (limit 60 s) and gave 8 valid questions (6 multiple choice, 1 order, 1 match, levels 1 to 4), each wrong option with a reason, with only the teacher's source.
    - Save answered 201 with a 10 character id in 0.6 s. Loading it gave back the same lesson, cacheable (`max-age=300`, CDN HIT) and readable from any site. The share link, `/studio/` and `/studio` all open. Bad requests got 415, 400 and 422, and bad ids 404, all as JSON.
    - The 6th generate request in an hour got `429 rate_limited` with `Retry-After` in 0.3 s, so it never reached Claude. Real Claude calls in total: 5 (one of them ended in 422 because Claude's lesson failed the fairness check twice, which the server handles as designed).
    - Tests and typecheck, once for all workspaces: kit 222, Hollowmere app 1,325, api 85 tests pass; no type errors.
    - **Not done in this run:** playing the first zone of a saved lesson in a browser, scanning the QR code with a phone, and the Chrome and Firefox check of `/studio/` and the picker. Do them by hand on the live site (they use no Claude calls), or in task 12.

## SHOULD tier (by November 28, 2026)

- [ ] 11. [SHOULD] Docs and steering updates (all)
  - `api/README.md`: endpoints, env vars, how to run the migration, how a second app loads a pack by id.
  - Add a short entry to `docs/kiro-diary.md`.
  - After the user approves the deviations table in design.md, update `game-design.md` and `tech.md` to match, and mark Hollowmere Req 3.5 as changed.

- [ ] 12. [SHOULD] Studio quality pass (Req 8, 9)
  - Screen reader labels, visible focus, `aria-live` for the generating and error states, contrast check on the parchment cards, narrow screen layout.
  - Friendly copy for each error code, with a kind Mortimer line on the error and rate limit messages.
