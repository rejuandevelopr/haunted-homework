# Tasks: The Séance Tutor (lean v1)

## How to work through this plan

- Follow `.kiro/steering/agent-rules.md`: edit files only with the file tools, run one simple command at a time (no `;`, `&&`, pipes or loops in the terminal), run workspace commands from the repo root with `--workspace`.
- Follow `tech.md` Definition of done: types pass, tests pass, no console errors, commit after every task. New assets go in `ASSETS.md` (this spec should add none: the board is SVG and CSS).
- Dependencies: none new. `apps/seance` uses `@hlk/kit` and the dev tools Hollowmere already has, with the same versions.
- Never write the banned word from requirement 5.2 anywhere. Use "spirit board".

### Credit budget (about 130 credits for the whole spec)
- No sub-agent runs, no spec re-reviews, no live Claude call, no Neon call. Read only the files a task names.
- Run only the tests of the workspaces a task touched. Run the full `npm test` once, in task 6.
- Screenshots: exactly one round in the whole spec, in task 6 (one desktop shot and one 390 px shot, taken together). Fix what they show by reading the code, not by taking more shots.
- Stop and report instead of retrying a failing step more than twice.

### End of every task
1. `npm run test --workspace <touched workspace>`
2. `npm run typecheck --workspace <touched workspace>`
3. `git add` the changed files by name, then `git commit -m "seance-tutor <n>: <title>"`

## Tasks

- [x] 1. Move the pack loader into the kit and add `playablePack` (Req 1, 2, 8.3)
  - Read `apps/hollowmere/src/game/packLoader.ts`, `rules/packRequest.ts`, `content/bundled.ts`, `content/bundledNames.ts`. Create `kit/src/loader/` as in design "Kit additions". Use `git mv` for the three JSON packs into `kit/src/content/` (enable `resolveJsonModule` in `kit/tsconfig.json` if needed).
  - Make the Hollowmere files thin wrappers with the same exports and signatures (the wrapper passes `import.meta.env.VITE_API_BASE` as `apiBase`). Do not change any other Hollowmere file, unless an import of a moved JSON file breaks.
  - Export from `kit/src/index.ts` with TSDoc. Add `kit/test/playablePack.test.ts`.
  - Run tests and typecheck for `kit` and `apps/hollowmere`. If the `api` bundle test fails because `kit/src` changed, run `npm run build --workspace @hlk/api` and commit the regenerated bundles (tech.md).

- [x] 2. Séance workspace and board model (Req 5.3, 7.1, 8.1, 8.2)
  - Create `apps/seance` (`package.json` named `seance-game`, `tsconfig.json`, `vite.config.ts`, `index.html`, empty `src/main.ts`) as in design "Séance app files". Run `npm install` once at the repo root so the workspace links.
  - Write `src/board/boardModel.ts` and `boardModel.test.ts`, including the property test.
  - Tests and typecheck for `apps/seance`.

- [x] 3. Flow model around the kit session (Req 2, 3.4, 3.5, 4.1)
  - Write `src/game/flow.ts` and `flow.test.ts` as in design "Flow model". Read `kit/src/engine/checkAnswer.ts` for the response shape and `kit/src/ui/narrator.ts` for the categories to use for the right line, the hint line and the spirit's question lead in. Use kit lines only.
  - Tests cover: a right multiple choice answer, a wrong one (phase `hint` then `card` then `asking`, and the card text holds the explanation and the distractor reason), a numeric fraction answer, and the session finishing with `buildReport` and `reportToText` returning text.
  - Tests and typecheck for `apps/seance`.

- [x] 4. (The Lantern Spirit narrator instead of kit lines) Views: title, board, cards, results, keyboard and a11y (Req 3, 4, 5, 6)
  - Write `src/ui/*` and `src/main.ts`: boot with `resolvePackRequest`, `loadPack`, `playablePack`, friendly failure line and demo lesson button (Req 1.2, 2.3), then title, séance and results as in design "Views". Style from kit `PALETTE` and `FONTS` only (CSS custom properties set from the tokens at start up). Follow `seance.jpg` for the layout, ignoring the mock artifacts listed in `art-style.md` (no red health bar, no word "answer" on plates).
  - One `aria-live="polite"` region for hints and results, visible focus ring, `prefers-reduced-motion`, 44 px targets, 390 px layout.
  - Typecheck and `npm run build --workspace apps/seance`. No screenshots in this task. Check with `get_diagnostics` on the new files.

- [x] 5. Build and deploy wiring (Req 7.2, 7.3)
  - Add `build:site` and point `build` at it in the root `package.json`. Update `vercel.json` `buildCommand`. Add `apps/hollowmere/.env.production` with `VITE_SEANCE_URL=/seance/`, the `.gitignore` exception and a comment in `.env.example`.
  - Read `studio/shareModel.ts` and `ui/screens/Menus.ts` (`onSeance`). Confirm a relative `/seance/` gives `/seance/?pack=<id>` (and nothing for a bundled lesson without an id). Fix only if wrong, with one unit test.
  - Run `npm run build` at the root. Check with `list_directory` that `apps/hollowmere/dist/seance/index.html` and `dist/index.html` both exist, and read the gzip size line of the Séance build (under 60 KB). Run `npm run check:prod --workspace apps/hollowmere`.

- [x] 6. One visual round, final checks, docs (Req 5, 6, 8) · Visual
  - Start `npm run preview --workspace apps/hollowmere` in the background (it serves `dist`, so `/seance/` works). Take ONE round: a 1280x800 shot of a question mid game (an option focused, planchette moved) and a 390x844 shot of the same, with `playwright`. Compare with `seance.jpg`. Fix differences by editing CSS once, without re-shooting. Stop the preview process.
  - In the same session of the browser, check the console is clean and that Tab, arrows, Enter and the explanation card work with the keyboard only (no extra shots).
  - Run `npm test` once at the root and `npm run typecheck`. Search `apps/seance` for the banned word (case insensitive) and fix any hit.
  - Update the `README.md` row for The Séance Tutor (path, live at `/seance/`, what it plays). Tick every task in this file.
