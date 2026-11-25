# Kiro build diary

Build diary for the Kiroween 2026 write-up (category: Skeleton Crew). Project: Haunted Homework (called Haunted Lesson Kit until Nov 16, 2026), with Hollowmere (3D FPS) and The Séance Tutor (2D spirit board tutor) built on it. Entries written before the rename keep the old name where they quote it.

How to read it: entries are in commit order. The first batch (up to Nov 14) was backfilled on Nov 14, 2026 from `git log`, `.kiro/specs/*/tasks.md`, `tasks.meta.json` and the code. Write new entries as you go, newest last.

Entry fields: **Built**, **Kiro feature**, **Problems and fixes**, **Credits**.

Conventions:
- Credits are not stored in the repo, so every backfilled entry says "not recorded". Fill them in from the Kiro usage page where you can. The plan keeps 10% of credits in reserve until Dec 1.
- Lines marked **Confirm:** are details the repo cannot show. Check them from memory before publishing.
- Times are local (+0600).

## Sessions

### 2026-11-14 · look-test task 1: Project setup
- **Built:** `apps/hollowmere` as a Vite + TypeScript (strict) app with three, postprocessing, three-mesh-bvh, vitest and fast-check, plus `dev`, `build` and `test` scripts. It was first created as `/game` and moved in the restructure below. Commit `be88f7c` (17:47).
- **Kiro feature:** Spec task. `tasks.meta.json` records two executions of task 1 on Nov 10 (about 18:19 and 18:34 local), the same day as the setup commit `e568a93`. That commit added the steering files (`product`, `tech`, `art-style`), the look-test spec (requirements, design, tasks) and the `asset-license-check` hook. The game code was only committed on Nov 14.
- **Problems and fixes:** None recorded.
- **Credits:** not recorded.

### 2026-11-14 · look-test task 2: Asset pipeline
- **Built:** `scripts/optimize-assets.mjs` (gltf-transform: dedup, prune, meshopt geometry, WebP textures at 1024 px), `kitRegistry.ts` (kit key to model path), and `AssetLoader` with caching. A follow-up added tests for the optimizer and a registry path check, then marked the task complete. Commits `be88f7c` (17:47) and `6e427ce` (17:53).
- **Kiro feature:** Spec task (execution recorded Nov 11 in `tasks.meta.json`). The same commit added the `game-design` and `plan` steering files, the `kit-core` spec, and two more hooks (`run-kit-tests`, `validate-question-packs`).
- **Problems and fixes:** The first registry used placeholder paths (for example `models/kaykit-city/building_A.glb`) for packs that were not downloaded yet. The follow-up commit added tests for the optimizer and a registry path check. See "Asset import" below for how the registry later got real paths.
- **Credits:** not recorded.

### 2026-11-14 · Monorepo restructure
- **Built:** Moved `/game` to `/apps/hollowmere` and added a root `package.json` with workspaces `kit`, `apps/*`, `api`, plus root `build`, `typecheck` and `test` scripts. One lockfile at the root. `.gitignore` now covers `node_modules/`, `dist/` and `*.local`. The spec docs (`design.md`, `tasks.md`) were updated to the new path. Script paths and test paths were fixed (`optimize-assets.mjs`, `optimizeAssets.test.ts`, `kitRegistry.test.ts`, `vite.config.ts`). Commit `9f0c22c` (18:03).
- **Kiro feature:** Chat (a one-off restructure, not a spec task).
- **Problems and fixes: the Windows file lock.** A Windows file lock got in the way of moving the old `game/` folder. What the repo shows: git recorded every file as a rename with 100% similarity (`{game => apps/hollowmere}/...`), so history followed the files, and an empty `game/` directory is still on disk. The root `package-lock.json` replaced `game/package-lock.json`.
  **Confirm:** which process held the lock (dev server, editor watcher, antivirus or Kiro itself), and the exact workaround, in order. The repo does not record either.
  Possible rule of thumb for the write-up, if it matches what happened: stop dev servers and file watchers before moving a folder that contains `node_modules`.
- **Credits:** not recorded.

### 2026-11-14 · Steering: agent-rules
- **Built:** `.kiro/steering/agent-rules.md`, `inclusion: always`. Commit `3a669f4` (18:06), three minutes after the restructure. The rules:
  - Edit files only with the built-in file tools, never through PowerShell scripts, one-liners or redirection.
  - Run one simple terminal command at a time. No chaining with `;`, `&&`, pipes or loops.
  - Use the terminal only for `npm`, `npx`, `node`, `git` and read-only checks.
  - Run app commands from the repo root with `--workspace`, and never leave a terminal open inside an app folder.
  - Say what will be deleted and why before any delete.
- **Kiro feature:** Steering (always included, so every later session loads it).
- **Problems and fixes:** The rule exists to stop the agent from editing files through PowerShell (scripts, one-liners, redirection), which is easy to get wrong on Windows with quoting and encoding. Edits through the built-in file tools show up as normal diffs. Putting it in an always-included steering file applies it to every task without repeating it in each prompt. It also bans chained commands and terminals left inside an app folder, which fits the commit landing right after the restructure.
  **Confirm:** the exact incident that prompted the rule (what the agent did through PowerShell, and what broke), and whether PowerShell edits stopped afterwards.
- **Credits:** not recorded (one small file).

### 2026-11-14 · look-test task 3: Toon materials and palette
- **Built:** `palette.ts` (tokens from `art-style.md`), one shared 3-step gradient ramp, a material cache, and `toonify(object)` that swaps every material for a `MeshToonMaterial`. Tests cover the palette and the ramp. Commit `72a8c77` (18:11), status update `cc0ae71`.
- **Kiro feature:** Spec task. Two executions recorded at 18:08 and 18:11.
- **Problems and fixes:** The first palette was purple-leaning (the test still carries an old purple color as an example). The art direction later changed to "Moonlit blue and pumpkin" (cool blue and teal, no purple surfaces), so the palette test grew rules: no purple hue (255 to 330 degrees) on any surface token, and environment tokens stay between 190 and 240 degrees. The old purple colors are kept in a test as an example that must now land on `night-navy`.
- **Credits:** not recorded.

### 2026-11-14 · look-test task 4: Renderer and postprocessing stack
- **Built:** `Renderer.ts` with an `EffectComposer`: render pass, ink edge outline (depth and normals), bloom, palette grade, vignette, tone mapping. Settings are plain data with tests (`postSettings`, `postEffects`). Commit `4069330` (18:23). Two tuning commits followed: `93622f3` (3 px lines including inner edges, hard toon bands, palette-true ground) and `58eec65` (cool moonlight key light, warm light pools, spec docs updated to 3 px).
- **Kiro feature:** Spec task (executions at 18:12 and 18:24), then chat for the tuning passes.
- **Problems and fixes:** The tuning commit shows two things that needed fixing after the first pass. Outlines had to become 3 px and include inner edges (new `inkEdge.ts` with tests), and three's hemisphere light blurred the toon bands on curved shapes, so the toon shader now splits ambient light into two hard tones. The ground was also moved onto palette colors.
- **Credits:** not recorded.

### 2026-11-14 · look-test task 5: Sky dome shader
- **Built:** `Sky.ts` and `skySettings.ts`: an inverted sphere with a custom shader. Posterized fbm clouds in 3 bands, a moon disc with halo, slow drift. Tests in `sky.test.ts`. Commit `13e4d05` (18:49).
- **Kiro feature:** Spec task (executions at 18:43 and 18:49).
- **Problems and fixes:** None recorded.
- **Credits:** not recorded.

### 2026-11-14 · Art direction rework and the shadow acne fix
- **Built:** Two commits between tasks 5 and 6.
  - `c134d47` (19:19): the "Moonlit blue and pumpkin" art direction. New palette, concept images in `docs/concept`, and `timeOfDay.ts`, one value (0 night, 1 sunrise) that blends sky, fog, hemisphere light and key light. First moon shadow map.
  - `aef0090` (19:37) and `b8fae27` (19:42): the shadow fixes below.
- **Kiro feature:** Steering (`art-style.md` and `game-design.md` were rewritten first, then the code followed them), then chat for the fixes. The lighting work sits under spec task 7 ("Moon light with shadows").
- **Problems and fixes: shadow acne, root cause back faces.** The moon shadow showed heavy stripes on the street and building walls, and the shadows came out near-black.
  - First attempt: tune `bias` and `normalBias` (-0.0005 and 0.03 on a 2048 map). Stripes stayed, so the bias values were not the cause.
  - Root cause: three's default is to render back faces into the shadow map. A face turned slightly away from the light still got the toon mid band, but its back face was the caster in the map and tested against its own depth. That gives stripes no bias value can fix.
  - Fix: toon materials cast shadows from the same faces they draw (`shadowSide: side` in `toonMaterials.ts`). Lit faces are then cleared by the normal bias, and faces turned away are reliably in shadow.
  - Also fixed in the same commit: (1) the shadow frustum is fitted to the play area box every time the light moves, and both biases are derived from the fitted frustum (2 texels normal bias, 2 cm depth bias), so they stay right when the area, angle or map size change. (2) Shadows no longer remove the light. The shader keeps the toon lighting and tints the result 60% toward `night-navy` through a hard threshold, so a shadow is one flat band and never pure black. (3) The moon was raised to 26 degrees so shadows stay short.
  - `b8fae27` then dropped the map from 4096 to 2048 once the fit made that enough. Tests in `lighting.test.ts` and `toonMaterials.test.ts` guard the bias ranges and the front-face setting.
- **Credits:** not recorded.

### 2026-11-14 · Asset import: 31 of 356 models
- **Built:** Ran the optimizer on five downloaded CC0 packs (KayKit Skeletons, KayKit Halloween Bits, KayKit Character Animations, Kenney Fantasy Town Kit, Kenney Graveyard Kit). The packs hold 356 `.glb` and `.gltf` files. Only the 31 that Hollowmere Lane uses are committed under `assets/models/`: 8 Halloween Bits props, 4 skeleton files (2 characters, 2 animation clips), 13 Fantasy Town pieces, 6 Graveyard pieces. The registry sum is 1.25 MB against the 15 MB first-load budget. `ASSETS.md` marks the packs as downloaded and says where the licenses come from. Commit `5dc3bf7` (20:13).
- **Kiro feature:** Chat, plus the `asset-license-check` hook, which is set up to fire when a file is created under `/assets` and to check `ASSETS.md`. The `ASSETS.md` update landed in the same commit. **Confirm:** that the hook actually fired in this session.
- **Problems and fixes: the allowlist.** `optimize-assets.mjs` converts every model it finds, and running it over five packs produced 356 files. Committing all of them would bloat a public repo and would break the rule that every asset is listed in `ASSETS.md`. The fix is an allowlist, which is `KIT_REGISTRY` in `kitRegistry.ts`. Only registry entries are committed, and the game loads a model only when a level layout names its kit key, never a whole folder. The Character Animations pack was optimized but is not in the registry yet, so it stays uncommitted. The registry paths were also rewritten from placeholders to the real pack paths.
- **Credits:** not recorded.

### 2026-11-14 · look-test task 6: Street layout and scene builder
- **Built:** `street.layout.ts`: a 40 m cobblestone street, jettied and leaning timber houses, a lamp post every 10 m, doorstep pumpkins, curb clutter, and a graveyard plot and gate at the start. `layout.ts` holds the layout format (with an optional `rotZ` lean) and the `parseLayout` validator. `SceneBuilder.ts` uses one `InstancedMesh` per kit mesh. `measure-kits.mjs` generates `kitBounds.ts`, and `shot.mjs` takes headless screenshots. Property-based tests cover the parser (bounds, unknown kit keys rejected) and the street rules (floor gaps, light spacing, moon in the rooftop gap). Commit `0f0501e` (20:49).
- **Kiro feature:** Spec task (marked complete in `tasks.md` in the same commit; no execution record in `tasks.meta.json`).
- **Problems and fixes:** The moon azimuth was moved from 18 to 4 degrees (and the sun from -20 to -4) so both sit in the gap between the rooftops at the street end, as in `street.jpg`.
- **Credits:** not recorded.

### 2026-11-14 · look-test task 7: Lighting, fog and particles
- **Built:** A pool of 4 pumpkin point lights that follows the lanterns nearest the camera, with a fade so nothing pops on hand-over. Candlelit and dark window panes. Dusk-teal height fog on top of `FogExp2`. GPU ember particles around the lanterns in an overlay pass with no ink lines. Outline detail lines fade from 10 to 22 m, so far cobbles stop flickering. The atlas remap described below. About 93 draw calls. Commit `8fe561e` (22:00).
- **Kiro feature:** Spec task (marked complete in `tasks.md`; no execution record in `tasks.meta.json`).
- **Problems and fixes: palette remap with a test that blocks pink, red and green surfaces.** The KayKit and Kenney atlases paint walls brown, roofs and fences green, and stone lavender, which breaks the rule that only palette tokens are allowed and that the scene is cool blue and teal. Recoloring the models by hand would not scale, so the toon shader remaps colors instead (`atlasRemap.ts`):
  - Each kit names a remap table by surface role (`timber-wall`, `roof`, `stone`, `iron`, `pumpkin`, `lantern`). Every texel snaps to the nearest source color of its table and becomes that entry's palette token. Plaster goes to `stone-blue`, beams to `night-navy`, green tiles to `stone-blue`, green fence bars to `ink-night`, lavender cobbles to `stone-blue`.
  - Jack o' lantern faces and lantern glass keep a glow, so bloom picks them up.
  - The guard is `atlasRemap.test.ts`. One test checks that every remap target is in `ENVIRONMENT_TOKENS`, a list that leaves out `blood-candy` (red and pink), `slime` (green) and `bone`. A remap table that tries to make a wall pink, red or green fails the test. Other tests check that every source maps to itself, that tables fit the shader's 16-entry limit, that glow is only allowed on `candle` and `pumpkin`, and that every static scenery kit has a table.
  - It works together with the `palette.test.ts` rules from task 3 (no purple, cool environment hues).
  - The CPU function `remapAtlasColor` mirrors the shader lookup so tests can run without WebGL. The comment in the file tells you to keep the two in sync.
- **Credits:** not recorded.

### 2026-11-14 · Steering: concept references
- **Built:** A "Concept references" section in `art-style.md` that maps each image in `docs/concept/` to the screen it targets. It also says to take colors from tokens, not from the images. The concept JPGs were compressed from about 2.6 MB to under 400 KB each. Commit `edd5dbe` (22:59).
- **Kiro feature:** Steering (the file is always included, so later specs inherit the references).
- **Problems and fixes:** The mock images contain colors the palette bans (brown timber, purple candy) and mock artifacts (a red health bar behind "Lives", placeholder footers). The steering file says to ignore those. The full-size originals are kept in `.shots/concept-originals`, which is git-ignored.
- **Credits:** not recorded.

### 2026-11-15 · Playwright MCP look review of the street
- **Built:** No game code. Added `.kiro/settings/mcp.json` with the Playwright MCP server (`npx @playwright/mcp@latest`). Through it, the agent opened the dev server at `http://localhost:5173`, waited 3 seconds, took a screenshot and compared it with `docs/concept/street.jpg`. The review turned into sub-tasks 12.1 to 12.7 in `.kiro/specs/look-test/tasks.md`:
  - Three main differences, by impact: (1) smooth, upright houses instead of crooked half-timbered ones, with a warm tan wash on the left walls that the palette bans; (2) cobbles that read as flat slabs, with noisy outline scribbles in the distance and no curbs; (3) a flat, off-center moon, hard-edged clouds and weak distance fog.
  - Smaller gaps: no glowing jack o' lanterns on the doorsteps, no window candles, lanterns on free-standing gallows posts instead of wall brackets, and a stone cross in the right foreground that the reference does not have.
- **Kiro feature:** MCP (Playwright). The agent drove a real browser against the running game and read the PNG back, so the comparison used the rendered frame, not the code.
- **Problems and fixes:**
  - The browser window was 677x861 (portrait), so the framing and sky coverage did not match the 1920x1072 reference. Task 12 now says future screenshots use 1920x1080 and tells the agent to call `browser_resize` first. The review only listed differences that hold at any aspect ratio.
  - The page logged one console error, a 404 for `/favicon.ico`. The Definition of done says no console errors, so a pumpkin `favicon.svg` was added next to `apps/hollowmere/index.html` and linked from it. A first attempt put it in `apps/hollowmere/public/`, where Vite ignored it, because `vite.config.ts` sets `publicDir` to the shared `/assets` folder. The console still looked clean, but only because the browser quietly ignored the HTML fallback served for `/favicon.svg`. The fix was found by fetching the icon URL in the browser and checking its content type (now `image/svg+xml`). Lesson: a clean console does not prove the file is served.
  - The spec for task 6 describes doorstep pumpkins and a lamp every 10 m, but the screenshot showed small unlit pumpkins and gallows lamps. A passing layout test does not prove the look, which is the reason for a screenshot review.
  - Playwright MCP wrote its logs and snapshots to `.playwright-mcp/` in the repo root. That folder is now in `.gitignore`.
- **Credits:** not recorded.

### 2026-11-16 · Rename: Haunted Lesson Kit becomes Haunted Homework
- **Built:** The product name changed from "Haunted Lesson Kit" to "Haunted Homework". Hollowmere stays as the town and the 3D game. The Séance Tutor is unchanged. Updated `product.md` (new Naming section, title and one line), `game-design.md`, `art-style.md`, `tech.md` and `plan.md` (headings and intro lines), and the page title in `apps/hollowmere/index.html` (now "Haunted Homework: Hollowmere"). The Title screen spec in `game-design.md` now says logo "HAUNTED HOMEWORK" and subtitle "Tonight in Hollowmere: Fractions". The `title.jpg` row in `art-style.md` has the same tag text and a note that the concept image still shows the old logo. There was no README, so a short one was created with the new name.
- **Kiro feature:** Steering. All four `inclusion: always` files carry the name, so later specs and sessions pick it up without extra prompting. The Naming section in `product.md` records what changed and what did not.
- **Problems and fixes:** By request, folders, package names and file paths were not renamed. That leaves the old name in places that are not user facing: the root `package.json` name (`haunted-lesson-kit`), `@hlk/kit` and the `hlk` shader uniform prefix. Those can change later in a separate commit if wanted. The `dist/` build of Hollowmere still has the old page title until the next build. The "Hollowmere Studio © 2026" footer in the studio concept images is listed as placeholder text in `art-style.md`, so it was left alone. The working tree held many untracked asset files, so only the files for this change were staged.
- **Credits:** not recorded.

### 2026-11-26 · lesson-studio-backend: from topic to shared link
- **Built:** A spec (10 requirements, 12 tasks, MUST first) and its tasks 1 to 10: Neon Postgres tables and migration, a pure kit builder (input checks, prompt, repair message), `POST /api/generate` (Claude with a forced tool call, one repair try), `POST /api/pack`, `GET /api/pack/:id`, rate limits with a daily kill switch, two bundled lessons (Solar System, Ancient Egypt) and a lesson picker on the title screen, and the Lesson Studio page at `/studio/` (form, preview with delete, save, link, QR code, Play now). Live on Vercel. On production one generate call took 11.2 s and the 6th call in an hour got 429 in 0.3 s.
- **Kiro feature:** Specs, steering, powers and MCP. The spec listed the steering deviations up front, so the docs could be updated in one pass once the user decided (task 11). The Neon power's skills gave the branch-first flow (`dev` for tests, `production` last, connection strings written to a git-ignored file, never printed). Playwright MCP measured layouts by script and took the few screenshots. A `PostFileSave` hook ran the kit tests after every kit file change.
- **Problems and fixes:**
  - The first deploy answered 500 (`ERR_MODULE_NOT_FOUND`). The risk was written in the design, but tests, typecheck and `vite build` all passed, because none of them load `api/` the way Vercel does (plain Node, which needs file extensions). The local `vercel build` could not run on Windows (symlink permission). Fix: esbuild bundles each route, the bundles are committed, and a test loads each one in a plain Node process. Lesson: a green build does not prove a function loads.
  - The kit's `validatePack` needs 8 questions, so the request for 6 to 15 became 8 to 15, decided with the user instead of changing the kit.
  - The agent's own live check expected an `s-maxage` header that Vercel's CDN removes. The site was right and the check was wrong, found by reading the real headers.
  - The screenshot tool returned the page one step behind twice (a blank page, then the previous screen). Layouts were checked by measuring the page instead, with at most two screenshot rounds per visual task.
  - Two secrets showed up in a screenshot (a dev database password and the salt). Both were rotated. Rule kept since: never print or paste a connection string.
  - A secret scan test first flagged text inside the Neon driver. The pattern was tightened to real credential shapes.
- **Credits:** not recorded. Real Claude calls on production: 5 (Haiku), one of them a 422 because the lesson failed the fairness check twice.

## Write-up notes


## Nov 17: Validator caught an AI mistake

Kit-core task 4 built validatePack() with 44 unit tests and a fast-check property test (300 runs, never throws on arbitrary JSON). When both fixtures ran through it, it flagged fractions-grade5.json question fr-14: "2/5" and "4/10" were both options, so the question had two correct answers. The fixture was fixed ("4/10" became "3/10"). This is why every pack, human or AI written, must pass validatePack() before a student sees it. Screenshot: docs/evidence/validator-caught-fr14.png

## Nov 18 to 19: Kit-core finished

All 9 kit-core spec tasks done: fraction math, pack schema, validator, answer checking, adaptive session, learning report, UI tokens and narrator, public API and README. 168 kit tests including property tests (fast-check, 300 runs each). Spec review caught two things the AI invented on its own: grave themed health labels ("ONE FOOT IN THE GRAVE") that did not fit a kids' product, replaced with candle labels and written into requirement 6, and a duplicate copy of the health logic inside the Hollowmere HUD, removed so the app imports it from @hlk/kit. The README example is itself a test, so the docs cannot drift from the code.
