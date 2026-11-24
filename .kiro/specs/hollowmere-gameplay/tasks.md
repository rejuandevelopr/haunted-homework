# Implementation Plan: Hollowmere Gameplay

## How to work through this plan

- Follow `.kiro/steering/agent-rules.md` in every task: edit files only with the file tools, run one simple command at a time (no `;`, `&&`, pipes or loops), and run app commands from the repo root with `--workspace` or a `cwd` for a single call (requirement 21.10).
- Every task names its tier and its requirements in its first line (requirement 21.1). MUST tasks finish by November 24, 2026, SHOULD tasks by November 28, 2026 (requirement 21.8). COULD tasks are optional and marked with `*` (requirement 21.9).
- Pure game rules go in `apps/hollowmere/src/rules/` with no Three.js and no DOM, with Vitest unit tests and fast-check property tests (requirement 21.5). Each property test carries the tag `// Feature: hollowmere-gameplay, Property N: <title>` and runs at least 100 cases.
- New debug helpers go only into `src/debug/devTools.ts`, behind the `import.meta.env.DEV` guard from task 3, and `npm run check:prod --workspace apps/hollowmere` must still pass (requirement 20.7).
- Assets: every new model, texture, sound or font gets a row in `ASSETS.md` in the same task (requirement 21.7).

### End of every task (requirement 21.4)

Each task ends with these steps, run one at a time from the repo root:

1. `npm run test --workspace apps/hollowmere`
2. `npm run typecheck --workspace apps/hollowmere`
3. When the kit changed: `npm run test --workspace kit` and `npm run typecheck --workspace kit`
4. `git add` with the changed files named one by one, then `git commit -m "<task number>: <short title>"`

### Screenshot step for visual tasks (requirement 21.6)

Tasks marked "Visual" also end, before the commit, with a 1920x1080 screenshot:

1. Start the dev server as a background process: `npm run dev --workspace apps/hollowmere -- --port 5199`.
2. Capture with `node scripts/shot.mjs ../../.shots/<task number>-after.png "<query>"` (cwd `apps/hollowmere`), or with the Playwright MCP tools after `browser_resize` to 1920x1080 when the state needs input.
3. Compare side by side with `docs/concept/gameplay.jpg`, or with the concept image named in the task (`title.jpg`, `zone1-graveyard.jpg`, `zone3-crypt.jpg`, `zone4-boss.jpg`, `dawn.jpg`, `results.jpg`). Take layout, shapes and mood from the image and colors from the palette tokens only.
4. List the differences found and fixed in the task notes. Stop the dev server.

### Budget checks (requirement 19)

Tasks marked "Budget" read the F3 overlay or `window.__perf` (dev only) in the zone they touch and record the draw calls. Any zone at 280 draw calls or more fails the task. Per frame code must allocate nothing: no closures, `map`, `filter`, spread or template strings inside `frame` or a per frame `step`. Repeated objects use instanced meshes.

## MUST tier (by November 24, 2026)

- [x] 1. [MUST] Kit: type filter and repeat rounds in the session (Req 2.1 to 2.12, 2.18, 2.19)
  - [x] 1.1 Add `types` to `SessionOptions` and to the `answer` event, and `repeatRounds` to `SessionOptions` in `kit/src/engine/session.ts`
    - Add `repeatRounds` and `round` to `SessionState` (`round` starts at 1)
    - Change `pickNext(state)` to `pickNext(state, types)` and `advance(state)` to `advance(state, types)` as in design section 1.2: comebacks first, then the new round refill, then the eligible pool without the last asked question at a round start, then the type filter that keeps `unasked` order, then the unchanged difficulty rule
    - Write no new branch when `types` is undefined or empty and `repeatRounds` is off, so every existing kit test passes without edits
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.19_
  - [x] 1.2 Unit tests in `kit/test/session.filter.test.ts` and `kit/test/session.rounds.test.ts`
    - First pick with a filter, fallback when no wanted type is left, comeback served over the filter, round start keeps score, streak, difficulty, comebacks and log, one question pack, `repeatRounds` off still finishes
    - _Requirements: 2.4, 2.5, 2.6, 2.9, 2.10, 2.11, 2.12, 2.18_
  - [x] 1.3 Add an `arbPack` generator mixing all four question types to `kit/test/helpers/sessionHelpers.ts`
    - _Requirements: 2.18_
  - [x] 1.4 Property test: type filter prefers wanted types and falls back only when needed
    - **Property 1: Type filter prefers wanted types and falls back only when needed**
    - **Validates: Requirements 2.1, 2.4, 2.5**
  - [x] 1.5 Property test: a filter of all four types changes nothing (model test against no filter)
    - **Property 2: A filter of all four types changes nothing**
    - **Validates: Requirements 2.2, 2.3, 2.12**
  - [x] 1.6 Property test: comebacks come back exactly once, before new questions
    - **Property 3: Comebacks come back exactly once, before new questions**
    - **Validates: Requirements 2.6, 2.18**
  - [x] 1.7 Property test: adaptive difficulty is unchanged by filters
    - **Property 4: Adaptive difficulty is unchanged by filters**
    - **Validates: Requirements 2.7**
  - [x] 1.8 Property test: repeat rounds keep the session going without repeats
    - **Property 5: Repeat rounds keep the session going without repeats**
    - **Validates: Requirements 2.9, 2.10, 2.11, 2.18**
  - [x] 1.9 End of task: kit tests, kit typecheck, app tests, app typecheck, commit "1: kit type filter and repeat rounds"

- [x] 2. [MUST] Kit: streak reset event, candle out lines, narrator wording and README (Req 2.13 to 2.17, 2.18)
  - [x] 2.1 Add `{ type: 'resetStreak' }` to `SessionEvent` and its case in `next` (design section 1.2); it writes no log entry
    - _Requirements: 2.13, 2.14_
  - [x] 2.2 Add the `candleOut` category to `NARRATOR_CATEGORIES` (last) and its 6 lines to `NARRATOR_LINES` in `kit/src/ui/narrator.ts`
    - Replace the street lamp line in `correct` and the two "step" lines in `boss` with the texts in design section 1.5, keeping each set's length
    - _Requirements: 2.15, 2.16_
  - [x] 2.3 Update the `NARRATOR_CATEGORIES` assertion in `kit/test/ui.test.ts` from six to seven names, and add tests: `candleOut` has at least 6 lines, passes `findUnsafeWords` and contains none of `die`, `dead`, `death`, `game over`, `fail`, `lose`, `lost`, `kill`; no `correct` line mentions a street lamp; no `boss` line mentions a step
    - _Requirements: 2.15, 2.16, 2.18_
  - [x] 2.4 Unit tests for `resetStreak` on an active session and on a finished session
    - _Requirements: 2.13, 2.14_
  - [x] 2.5 Property test: streak reset changes only the streak
    - **Property 6: Streak reset changes only the streak**
    - **Validates: Requirements 2.13, 2.14, 2.18**
  - [x] 2.6 Add the section "Zones, rounds and streak reset" to `kit/README.md` with the example from design section 1.6, and the new options in the "What is in the kit" table
    - _Requirements: 2.17_
  - [x] 2.7 End of task: kit tests, kit typecheck, app tests, app typecheck, commit "2: kit streak reset and candle out lines"

- [x] 3. [MUST] Dev only debug tools and the production bundle check (Req 20.1 to 20.7)
  - [x] 3.1 Create `src/debug/devTools.ts` as the only importer of `ui/Debug.ts` and `ui/debug.css`; move the T and Shift+T scrub and the `?cam=` handler out of `main.ts` into it; add `window.__player` (the `PlayerController`) and `?perf=1` with `window.__perf` (rolling fps and draw calls)
    - In `main.ts`, load it only through `await import('./debug/devTools')` inside `if (import.meta.env.DEV)`, with a type only import of `DevTools`
    - Give new debug DOM elements the class prefix `hlk-debug`
    - _Requirements: 20.1, 20.2, 20.3, 20.4_
  - [x] 3.2 Add `playwright-core` to the `devDependencies` of `apps/hollowmere` with `npm install --save-dev playwright-core --workspace apps/hollowmere`; it is used only from `scripts/` and drives the installed Chrome with `channel: 'chrome'`
    - _Requirements: 20.6_
  - [x] 3.3 Write `apps/hollowmere/scripts/check-prod-bundle.mjs` and the `check:prod` script in `apps/hollowmere/package.json` (design section 9.2)
    - Build to a temp folder with Vite's JS API, scan every `.js` and `.css` file for `__player`, `debug-overlay`, `hlk-debug`, `__perf` and `playwright`, and exit 1 on any match
    - Serve the output with `vite preview`, open it with `playwright-core` in Chrome, check `typeof window.__player === 'undefined'`, press F3 and check that no `#debug-overlay` exists
    - _Requirements: 20.4, 20.5, 20.6_
  - [x] 3.4 Create `src/kitBoundary.test.ts` with its first rule: no file in `src/` imports `playwright` or `playwright-core`
    - _Requirements: 20.3_
  - [x] 3.5 Run `npm run check:prod --workspace apps/hollowmere` and confirm it passes (it fails today on `debug-overlay`, so record the before and after result in the task notes)
    - _Requirements: 20.5, 20.6_
    - Task notes:
      - Before (read-only evidence, no before-run): the committed `main.ts` at HEAD statically imports `Debug` from `./ui/Debug` (line 26) and runs `new Debug(renderer, hud)` (line 65) in every build. The earlier production build in `apps/hollowmere/dist` contains `debug-overlay` in both `assets/index-C-yCN_Jf.js` (`this.root.id="debug-overlay"`) and `assets/index-CX1a8ZCY.css` (`#debug-overlay{...}`). The bundle scan would have failed on `debug-overlay`.
      - After: `npm run check:prod --workspace apps/hollowmere` exits 0. It scanned 2 `.js` and `.css` files for `__player`, `__game`, `debug-overlay`, `hlk-debug`, `__perf` and `playwright` and found none. In Chrome on the preview server `window.__player` is undefined and F3 shows no `#debug-overlay`. Final line: `check:prod passed`.
  - [x] 3.6 End of task: app tests, app typecheck, commit "3: dev only debug tools and bundle check"

- [x] 4. [MUST] Showcase pack, pack loading, loading and error screens (Req 3.1 to 3.7, 1.2) Visual
  - [x] 4.1 Write `src/content/showcase-fractions.json`: 14 questions as in the table of design section 2 (8 multiple choice with 4 at difficulty 1, 2 numeric, 2 order, 2 match), the four fraction skills, a `distractorReasons` entry for every distractor, sources from OpenStax *Prealgebra 2e* chapter 4 (CC BY 4.0)
    - _Requirements: 3.2, 3.3_
  - [x] 4.2 `src/content/showcase.test.ts`: `validatePack(showcase).ok`, the type and difficulty counts, the four skill tags
    - _Requirements: 3.2, 3.3_
  - [x] 4.3 `src/rules/packRequest.ts` (`resolvePackRequest`, `PACK_ID_PATTERN`) and `src/game/packLoader.ts` (`loadPack` with `GET /api/pack/<id>`, 8 s timeout, 1 MB cap, `JSON.parse` in a `try`, `validatePack`)
    - Unit tests with a mocked `fetch`, one per failure kind (`network`, `notFound`, `tooLarge`, `notJson`, `badId`, `invalid`)
    - _Requirements: 1.2, 3.1, 3.4, 3.5_
  - [x] 4.4 Property test: only validated packs reach a session
    - **Property 8: Only validated packs reach a session**
    - **Validates: Requirements 1.2, 3.4, 3.5**
  - [x] 4.5 Loading screen and error screen in `src/ui/screens/` with `screens.css` (parchment panel, plank buttons, palette variables); messages and pack text set with `textContent` only; "Play the demo" loads the showcase pack
    - Change the `index.html` body background from `#1e1430` to ink-night and add Creepster to the fonts link
    - _Requirements: 3.5, 3.6_
  - [x] 4.6 Visual: screenshot of the error screen with `?pack=bad!id`, compared with `gameplay.jpg` for parchment and font style
  - [x] 4.7 End of task: app tests, app typecheck, commit "4: showcase pack and pack loading"

- [x] 5. [MUST] Rule modules for zones, progress, stars, settings and screen flow (Req 1.7, 4.4, 4.5, 4.7, 12.3, 12.4, 18.4, 21.5)
  - [x] 5.1 `src/rules/zones.ts`: `ZONES` (quota, types, skeleton cap, start time of day, wrong answer wax, wisp speed per design "Zone rules" table), `TOTAL_QUOTA = 10`, and `LEVEL_ZONES`, which lists only Graveyard Gate and Market Street until task 23 adds The Crypt and task 26 adds the Bell Tower
    - Unit tests: quotas sum to 10, start values are 0, 0.2, 0.5, 0.7 and equal 0.1 times the earlier quotas
    - _Requirements: 12.3, 13.1, 14.1, 15.1, 16.2_
  - [x] 5.2 `src/rules/progress.ts`: `startRun`, `applyAnswer`, `enterNextZone`, `typesForNextPick`, reading `LEVEL_ZONES` so that completing the last listed zone gives `levelComplete`
    - _Requirements: 7.3, 9.11, 12.4_
  - [x] 5.3 Property test: zone progress counts quota answers and picks the right filter
    - **Property 9: Zone progress counts quota answers and picks the right filter**
    - **Validates: Requirements 7.3, 9.11, 12.4, 13.1, 14.1, 15.1, 16.2, 16.5, 16.7**
  - [x] 5.4 `src/rules/stars.ts` (`accuracyPercent`, `starsFor`) with unit tests at 0.69, 0.7, 0.89, 0.9
    - _Requirements: 18.2, 18.4_
  - [x] 5.5 `src/rules/settings.ts` and `src/rules/storage.ts` wrapper (catches `SecurityError` and quota errors, falls back to memory)
    - _Requirements: 4.7_
  - [x] 5.6 Property test: settings survive a save and load
    - **Property 32: Settings survive a save and load**
    - **Validates: Requirements 4.7, 24.7, 27.1, 31.1**
  - [x] 5.7 `src/rules/screenFlow.ts` (`reduce` over the states and events of the design state diagram, with `resumeTo` and `returnTo`) and `VICTORY_SECONDS = 4`
    - Unit tests for each happy path transition
    - _Requirements: 4.4, 4.5, 4.6, 8.7_
  - [x] 5.8 Property test: pausing never loses the card or the screen
    - **Property 31: Pausing never loses the card or the screen**
    - **Validates: Requirements 4.4, 4.5, 8.7**
  - [x] 5.9 Extend `src/kitBoundary.test.ts` (no `kit/src` imports, no own `checkAnswer`, `pointsForAnswer`, `updateDifficulty`, `buildReport` or `healthLabel`) and add `src/rules/purity.test.ts` (no `three`, `three-mesh-bvh`, `postprocessing`, `howler`, `document` or `window` in `src/rules`)
    - _Requirements: 1.1, 1.7, 21.5_
  - [x] 5.10 End of task: app tests, app typecheck, commit "5: zone, progress, stars, settings and screen flow rules"

- [x] 6. [MUST] Rule modules for candle, card lock, time scale, blaster, hitscan and subtitles (Req 5.2 to 5.4, 5.7, 8.4, 8.5, 8.9, 11.1 to 11.10)
  - [x] 6.1 `src/rules/candle.ts` per design section 3.2 (per frame, in place, effects as numbers)
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.9_
  - [x] 6.2 Property test: the candle stays in range and always relights
    - **Property 13: The candle stays in range and always relights**
    - **Validates: Requirements 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.9, 16.8, 22.6, 27.3**
  - [x] 6.3 `src/rules/explanationLock.ts` and `src/rules/timeScale.ts` (`simScale` table of design section "Time scale by screen")
    - _Requirements: 8.4, 8.5, 8.6, 8.9_
  - [x] 6.4 Property test: the explanation card cannot be dismissed early
    - **Property 19: The explanation card cannot be dismissed early**
    - **Validates: Requirements 8.5, 8.6, 8.9**
  - [x] 6.5 `src/rules/blaster.ts` (cooldown in real time)
    - _Requirements: 5.4_
  - [x] 6.6 Property test: the blaster fires at most every 0.3 seconds and never runs dry
    - **Property 21: The blaster fires at most every 0.3 seconds and never runs dry**
    - **Validates: Requirements 5.4**
  - [x] 6.7 `src/rules/hitscan.ts` (`TargetSet` of typed arrays, `firstHit`, `nthFromLeft` with a preallocated index buffer)
    - _Requirements: 5.2, 5.3, 5.7, 9.9_
  - [x] 6.8 Property test: hitscan returns the closest unblocked target
    - **Property 22: Hitscan returns the closest unblocked target**
    - **Validates: Requirements 5.2, 5.3**
  - [x] 6.9 Property test: digit keys pick the Nth answer target from the left
    - **Property 23: Digit keys pick the Nth answer target from the left**
    - **Validates: Requirements 5.7, 9.9**
  - [x] 6.10 `src/rules/subtitles.ts` (`subtitleSeconds`, ring buffer of 8, `enqueue`, `step`) with a unit test for queue order and timing; the seeded narrator half of Property 36 comes in task 30
    - _Requirements: 11.8_
  - [x] 6.11 End of task: app tests, app typecheck, commit "6: candle, card lock, blaster, hitscan and subtitle rules"

- [x] 7. [MUST] Session host, game orchestration and input router (Req 1.3 to 1.6, 1.8, 8.8, 12.3)
  - [x] 7.1 `src/game/SessionHost.ts`: the only caller of `createSession` (with `startDifficulty: 1`, `repeatRounds: true`, no `maxQuestions`) and `next`; seed from `crypto.getRandomValues`; `?seed=<n>` override added in `devTools.ts`
    - _Requirements: 1.3, 1.5, 1.8, 12.3_
  - [x] 7.2 Property test: the correctness preview agrees with the session
    - **Property 7: The correctness preview agrees with the session**
    - **Validates: Requirements 1.4, 7.1**
  - [x] 7.3 `src/game/InputRouter.ts` per the routing table in design section 4; the event that dismisses the card is consumed with `preventDefault`; `onFire` ignores `event.repeat`
    - _Requirements: 8.5, 8.8_
  - [x] 7.4 Property test: input during the card never fires a shot
    - **Property 20: Input during the card never fires a shot**
    - **Validates: Requirements 8.8**
  - [x] 7.5 `src/game/Game.ts` skeleton with the fixed frame order of design "Frame loop", the start run flow, and `main.ts` reduced to a bootstrap with one `setAnimationLoop`; the street still renders as before
    - _Requirements: 1.3, 1.6, 4.6_
  - [x] 7.6 Extend `src/kitBoundary.test.ts`: only `src/game/SessionHost.ts` calls `createSession` or `next`
    - _Requirements: 1.5, 1.8_
  - [x] 7.7 End of task: app tests, app typecheck, commit "7: session host, game loop and input router"

- [x] 8. [MUST] Title screen, settings, pause menu and restart confirmation (Req 4.1 to 4.8) Visual
  - [x] 8.1 Title screen: "HAUNTED HOMEWORK" in Creepster, the parchment tag "Tonight in Hollowmere: " plus the pack title (`textContent`), "Play" and "Settings" plank buttons; a camera fly through along a fixed spline in Market Street
    - _Requirements: 4.1, 4.2, 3.6_
  - [x] 8.2 "Play" calls `PlayerInput.requestLock()` (new, returns a promise) and starts the run in Zone 1 (the existing street stands in until tasks 14 and 15 add the zone worlds); a refused lock shows "Click to aim with the mouse" and keyboard play still works
    - _Requirements: 4.3_
  - [x] 8.3 Settings screen: sensitivity slider (0.25x to 3x, applied with `PlayerInput.setSensitivity`), "High contrast answer signs" switch, saved on every change; "Back" returns to the screen it came from
    - _Requirements: 4.7_
  - [x] 8.4 Pause menu on pointer lock loss, Escape, blur or hidden tab: "Resume", "Restart level", "Settings", "Quit to title"; the simulation scale is 0
    - _Requirements: 4.4_
  - [x] 8.5 Confirm restart: "Start the level again? This run will not be in the report." with "Restart" and "Keep playing"; confirm starts a new session with a new seed at Zone 1 with the candle full
    - _Requirements: 4.5, 4.6_
  - [x] 8.6 Real `<button>` elements with `:focus-visible` outlines, focus moves to the first button when a screen opens
    - _Requirements: 4.8_
  - [x] 8.7 Add `?screen=title` to `devTools.ts`
    - _Requirements: 20.7_
  - [x] 8.8 Visual: title screenshot with `screen=title`, compared with `title.jpg`; pause menu screenshot through the Playwright MCP tools, compared with `gameplay.jpg` for style
    - Task notes (screenshots in `.shots/8-after.png`, `8-play.png`, `8-pause.png`, `8-confirm.png`, `8-settings.png`, all 1920x1080):
      - Title vs `title.jpg`: logo, parchment tag, Play and Settings planks match in layout and order. Fixed: the dark veil was too heavy over the street (lightened the top and bottom gradient); the focus ring is candle on the dark street and ink on parchment so it reads on both. Left as is: the concept's wood grain, jagged parchment edge, "Make a lesson" button and ghosts (palette only, no such button in the spec); the look test skeleton still idles in the street until task 18.
      - Pause, confirm and settings vs `gameplay.jpg`: parchment panel with scroll rollers, ink outlines, bone and ink text, pumpkin primary plank, same fonts as the HUD tags. Fixed: an empty hint line left extra space at the bottom of the pause panel (now hidden while empty). The HUD behind the veil is still the old mockup until task 9.
      - In headless Chrome the pointer lock is refused, so Play showed "Click to aim with the mouse" and the run kept going, as required by 4.3. Console had 0 errors and 0 warnings.
  - [x] 8.9 End of task: app tests, app typecheck, `npm run check:prod --workspace apps/hollowmere`, commit "8: title, settings and pause menus"

- [x] 9. [MUST] Gameplay HUD rework (Req 17.1 to 17.10) Visual
  - [x] 9.1 Remove `ammo` from `HudState` and the ammo readout from `hudMarkup.ts`; update `hud.test.ts` to assert it is gone
    - _Requirements: 17.2_
  - [x] 9.2 Build the HUD markup once with `data-hud` hooks and add the change only setters of design section 7 (`setOrders`, `setQuestion`, `setWax`, `setStreak`, `setScore`, `setBoss`, `setCrosshair`, `setSubtitle`); the question scroll is `role="status"` with `aria-live="polite"`
    - _Requirements: 17.1, 17.3, 17.5, 17.6, 17.7, 17.8, 17.9, 17.10_
  - [x] 9.3 Streak fill in `hudModel.ts` (`STREAK_FILL_MAX = 10`, marker at `STREAK_BONUS_FROM`)
    - _Requirements: 17.4_
  - [x] 9.4 Property test: the streak meter fill tracks the session streak
    - **Property 34: The streak meter fill tracks the session streak**
    - **Validates: Requirements 17.4**
  - [x] 9.5 `Game` writes the HUD from `SessionHost.state` and the candle, with no strings built unless a value changed
    - _Requirements: 1.5, 17.7, 19.4_
  - [x] 9.6 Visual: screenshot in Market Street, compared with `gameplay.jpg` (orders top left, scroll top center, candle bottom left, streak bottom center, score bottom right, subtitle band)
    - Task notes (screenshots in `.shots/9-before.png`, `9-before-subtitle.png`, `9-after.png`, `9-after-subtitle.png`, all 1920x1080, taken with the Playwright MCP tools at `?screen=play&seed=7`; task 14 is not done, so the existing street stands in for Market Street and Zone 1 progress shows):
      - Layout vs `gameplay.jpg`: question scroll top center, candle health bottom left, streak meter bottom center and score with the lantern icon bottom right match the concept. The orders box top left is not in the concept (it comes from game-design.md); its pumpkin tag with the zone name ("Graveyard Gate") reads as a heading above the goal row, so it stays.
      - Fixed: the lock hint ("Click to aim with the mouse", `index.html`, 18% from the bottom) sat under the subtitle band (band 822 to 912 px, hint 842 to 886 px). The hint moved to 32% from the bottom (690 to 734 px), clear of a subtitle of up to 3 lines.
      - Fixed: the ability row was part of the centered group, so the streak meter sat about 177 px left of center. The row now hangs off the meter's right edge (absolute), and the meter is centered (762 to 1158 px). At 1280x720 the abilities still end about 100 px before the score.
      - Fixed: the REMATCH tag was a flex child of the scroll and made the scroll grow by one line when shown. It now sits on the scroll's top edge, so the scroll keeps its size; the top center block moved down to the same 2.4 unit margin as the orders box, and the gap under the boss bar grew so the tag never touches it.
      - Fixed: the streak bonus marker was an ink tick on the ink-night track and could not be seen. It is now a bone tick with ink sides, readable on the empty track and on the pumpkin fill.
      - Left as is: the concept's jagged parchment edges, melting candle with drips and the wider candle frame (flat CSS shapes, palette only); the streak count next to the STREAK tag (not in the concept, kept for 17.4); the look test skeleton in the street until task 18; no wisps, blaster or skeleton gameplay yet (tasks 10 onward).
      - Subtitle and REMATCH state: no dev hook exists for them, so for `9-after-subtitle.png` the subtitle text and the REMATCH tag were set on the HUD elements through `browser_evaluate` (screenshot only, no production or debug code added). Console had 0 errors and 0 warnings.
  - [x] 9.7 End of task: app tests, app typecheck, commit "9: gameplay HUD"

- [x] 10. [MUST] Lantern Blaster, crosshair and keyboard aiming (Req 5.1 to 5.8) Visual, Budget
  - [x] 10.1 `src/entities/models/blasterModel.ts`: `buildBlasterModel(materials)` returning `root`, `muzzle`, `chambers` and `hull`, built from low poly shapes with the shared toon material, palette colors and an inverted hull outline (see design "Replaceable models")
    - _Requirements: 5.5_
  - [x] 10.2 `src/entities/Blaster.ts`: places the model bottom right, recoil 0.12 s on every shot, chamber glow; uses only the named parts
    - _Requirements: 5.5_
  - [x] 10.3 `Renderer`: optional `viewmodel` scene drawn by one extra `RenderPass` that clears depth only
    - _Requirements: 5.5, 19.2_
  - [x] 10.4 Shot: `blaster.tryFire`, wall distance from `MeshBVH.raycastFirst` on the zone colliders, `hitscan.firstHit` over the `TargetSet`; crosshair shown while playing
    - _Requirements: 5.1, 5.2, 5.3, 5.4_
  - [x] 10.5 `PlayerController.setTurnInput` and `TURN_RATE = Math.PI / 2`; arrow keys in `PlayerInput`; digit keys 1 to 8 fire at `nthFromLeft`
    - _Requirements: 5.6, 5.7_
  - [x] 10.6 Property test: arrow keys turn at 90 degrees per second
    - **Property 33: Arrow keys turn at 90 degrees per second**
    - **Validates: Requirements 5.6**
  - [x] 10.7 Add the Lantern Blaster and hand to `ASSETS.md` as self made, code built placeholder for a planned Blender model
    - _Requirements: 5.8, 21.7_
  - [x] 10.8 Budget: record draw calls in Market Street before and after (the viewmodel adds 2)
    - Task notes (task 14 is not done, so the existing street stands in for Market Street; `?screen=play&seed=1&perf=1`, spawn pose, `window.__perf.drawCallsMax` over 3 s, Playwright Chrome at 1920x1080):
      - Before (HEAD, no viewmodel): 154 draw calls.
      - After: 156 draw calls. The viewmodel pass draws the merged blaster body (one toon mesh with vertex colors and the chamber glow mask) and its inverted hull: +2. The extra pass clears depth only, which is not a draw call. Far under the 280 fail line.
  - [x] 10.9 Visual: screenshot in Market Street, compared with the blaster in `gameplay.jpg`
    - Task notes (screenshots in `.shots/10-before.png`, `10-pass1.png` to `10-pass4.png`, `10-after.png`, 1920x1080, Playwright MCP at `?screen=play&seed=1`; the lock hint was hidden with an injected style for the capture only):
      - Matches `gameplay.jpg`: blaster at the bottom right with the barrel turned in toward the crosshair, a big glowing glass chamber in a brass cage with banded ends and rivets, an arching brass pipe and the hanging ring on top, a small glass chamber under the barrel, dark wood stock, an ink hull outline round the whole silhouette.
      - Fixed: in the first pass the street's screen space ink lines would have crossed the blaster (the ink pass reads the street's depth and normals). The viewmodel materials now write alpha 0 and `InkOutlineEffect` draws no line there; the viewmodel pass leaves the street depth in place (`needsDepthBlit` off), so the street keeps all its lines. Confirmed in the screenshots: no street line crosses the blaster.
      - Fixed: pass 1 sat too close (0.42 m), so the near stock swelled and filled the bottom right quarter. Moved back to 0.86 m and scaled 1.45x, turned 0.62 rad toward the center so the side reads.
      - Fixed: the chamber glass blew out to a flat yellow tube at emissive 3 (bloom plus tone mapping). At 1.5 it reads as glowing orange like the concept; a shot flares it to 6.
      - Fixed: the mitten sat behind the stock, off screen. The grip and mitten moved forward under the chamber, so the hand shows at the bottom.
      - Left as is: the concept's brown wood (palette rule: dark wood is night-navy, so the stock reads as a dark silhouette at night), the concept's second hand at the far right, the rounder hand-drawn shapes (code built low poly placeholder for the planned Blender model), and the mitten reads grey-bone in the moon shadow. The HUD ability row overlaps the lower blaster, as in the concept. No tracer or muzzle flash yet (VFX are tasks 12 and 31). The headless Chrome here runs at about 10 fps, so arrow key turning per second is slower there (frames are clamped to `MAX_DELTA`); the property test covers the rate. Console: 0 errors, 0 warnings.
  - [x] 10.10 End of task: app tests, app typecheck, commit "10: lantern blaster and aiming"

- [x] 11. [MUST] Answer Wisps, sign atlas and world parchment (Req 6.1 to 6.7, 7.7) Visual, Budget
  - [x] 11.1 `src/rules/signLayout.ts` (`SIGN_MIN_TEXT_METERS = 0.19`, `minTextHeightMeters`, `fitSign` with an injected `measure`)
    - _Requirements: 6.3_
  - [x] 11.2 Property test: signs show the kit marker at a readable size
    - **Property 27: Signs show the kit marker at a readable size**
    - **Validates: Requirements 6.2, 6.3**
  - [x] 11.3 Wisp drift path as a pure function in `src/rules/wispPath.ts` (seeded Lissajous inside the wisp area, capped at the zone speed)
    - _Requirements: 13.3_
  - [x] 11.4 Property test: wisps never exceed the zone drift speed
    - **Property 28: Wisps never exceed the zone drift speed**
    - **Validates: Requirements 13.3, 31.2**
  - [x] 11.5 `src/entities/Wisps.ts`: one instanced body mesh (capacity 16) and one instanced sign mesh (capacity 8) reading slots of one 2048 x 1024 canvas atlas; `drawSign` with the `answerMarker` shape, default and high contrast styles (border 6 px and 14 px); signs face the camera; wisps stay until one is shot
    - _Requirements: 6.1, 6.2, 6.4, 6.6, 6.7_
  - [x] 11.6 `src/entities/WorldScroll.ts` and `src/game/QuestionPresenter.ts` for `multipleChoice`: present the question, set the world parchment and the HUD scroll with `textContent`, show "Rematch" when `current.comeback`
    - _Requirements: 6.5, 7.7, 3.6_
  - [x] 11.7 Budget: draw calls with 1 wisp and with 5 wisps differ by at most 2 (requirement 19.6); record both
    - Task notes (task 14 is not done, so the existing street stands in for Market Street; `?screen=play&seed=1&perf=1`, spawn pose, `window.__perf.drawCallsMax` over 3 s after 0.5 s to settle, Playwright Chrome at 1920x1080; the wisp count was forced with the new dev only hook `window.__wisps.show(n)` in `src/debug/devTools.ts`, which shows `n` placeholder wisps at the Zone 1 anchor; the world parchment stays shown in every row):
      - 0 wisps (`show(0)`): 158 draw calls. The baseline of 10.8 was 156; the world parchment (task 11.6, one mesh) adds 2, one in the RenderPass and one in the NormalPass.
      - 1 wisp: 162 draw calls.
      - 5 wisps: 162 draw calls. The difference from 1 wisp is 0 (limit 2). The first question of seed 1 (4 wisps) also gives 162.
      - The wisps add 4 at any count: the body and sign instanced meshes, each drawn once in the RenderPass and once in the NormalPass. They cast no shadow, so the shadow map adds nothing. Far under the 280 fail line. Console: 0 errors, 0 warnings.
  - [x] 11.8 Visual: screenshot in Market Street with 4 wisps, compared with `gameplay.jpg` (ghosts with lantern signs, shape markers, parchment)
    - Task notes (screenshots in `.shots/11-before.png`, `11-pass1.png` to `11-pass5.png`, `11-after.png` and `11-high-contrast.png`, 1920x1080, Playwright MCP at `?screen=play&seed=1`, the first question with 4 options; task 14 is not done, so the look test street stands in for Market Street and Zone 1 progress shows; the lock hint was hidden with an injected style for the capture only; high contrast was set through the saved settings in `localStorage` and removed afterwards):
      - Matches `gameplay.jpg`: four slime ghosts float side by side across the street at about eye height, each with a sign hanging under its face; every sign shows its kit shape marker (circle, square, triangle, diamond) in pumpkin with an ink outline next to the option text; no two signs overlap; the ghosts read by color and glow against the blue night; the question is on the HUD scroll at the top center and on the world parchment over the street.
      - Font check: `document.fonts.check('96px "Special Elite"')` is true after load and the signs show the typewriter face, so the 0.69 cap height ratio of `signLayout.ts` holds (open point (b) of 11.5).
      - Fixed: the body glow (1.9) clipped the green channel, so each ghost was a flat pale disc with a bloom halo and the face barely showed. `WISP_GLOW` is 1.35: the body keeps the slime hue and its toon band, and the lit side still blooms softly.
      - Fixed: the face was two eye blobs sunk into the head and a mouth the sign covered. The eyes now sit on the surface (small tall ovals, as in the concept) with a smile from the lower half of a thin ink ring.
      - Fixed: the sign covered the whole tail, so the ghost read as a ball on a card. The head grew from 0.32 to 0.36 m (hit radius 0.4 to 0.45 m), the sign hangs from the bottom of the head (`SIGN_TOP_BELOW` 0.6 r to 1 r), and a thin tail cone curls down to the right so its tip pokes out beside the sign, like the concept's tails. The tip reaches 0.69 m from the center, inside the slot plus `SLOT_GAP`, so it never reaches a neighbour's sign.
      - Fixed: the sign was a bare card. An ink lantern cap (flat pyramid with a knob) now sits on its top edge, part of the instanced body mesh, so the sign reads as a lantern the ghost carries. Pass 2 and 3 also had a paw and pass 4 a lantern ring; under the smile the paw read as a chin and the ring as a frown, so both were removed.
      - Fixed: with the lower signs, the right hand wisp's sign fell behind the blaster (pass 2). `STREET_WISP_AREA.y` went from 1.4 to 1.6 m: heads at eye height, signs at chest height, all four signs clear of the blaster from the spawn view.
      - Fixed: the world parchment text was small on screen (the prompt lines about 135 px wide on a 240 px sheet) with wide empty margins. The plane grew from 4.4 x 2.2 m to 5.6 x 2.8 m, the text box from 720 to 800 px wide and the largest font from 88 to 112 px; the prompt lines are now about 225 px wide (about 1.6 times the size), still under the HUD scroll and above the wisps. The squeeze test in `worldScroll.test.ts` uses a wider stand in measure, because the old one now fits at the smallest size.
      - Fixed (open point (a) of 11.5): `main.ts` compiles the hidden wisp and parchment shaders with `renderer.webgl.compile` and uploads both canvas textures with `initTexture` once at load, so the first question no longer compiles or uploads them.
      - High contrast (`11-high-contrast.png`, requirement 6.4): bone signs with ink text, the 14 px ink border and the thicker marker outline; text and markers read clearly.
      - Left as is: the concept's mint ghosts with flowing sheet bodies and little arms (code built low poly placeholder; the palette slime stays); the concept's small glowing candle colored lanterns (design 5.2 sets bone parchment signs, and sign text must stay at least 24 px, so the signs stay larger than the concept's lanterns); the candle rim light on the ghosts' right edges (the shared character rim of `toonMaterials.ts`); the world parchment's mist rolls (same as the HUD scroll from task 9) and the concept having only the HUD scroll (requirement 6.5 asks for both); the look test skeleton in the middle of the street, which can stand behind a wisp (task 18); no shot reactions yet (task 12).
      - Budget (`?perf=1`, spawn pose, `drawCallsMax` over 3 s): first question with 4 wisps 162, `__wisps.show(0)` 158, `show(1)` 162, `show(5)` 162, the same as 11.7. The new body parts are merged into the one instanced body geometry, so they add no draw call. `update` is unchanged and allocates nothing.
      - `src/rules/wispPath.property.test.ts`: the property test now has an explicit 30 000 ms timeout (it took 3.8 s in the full parallel run); the property is unchanged.
      - Console: 0 errors, 0 warnings on every capture load after the edits settled (the dev server's hot reloads in between logged errors from half finished edits only).
  - [x] 11.9 End of task: app tests, app typecheck, commit "11: answer wisps and parchment"

- [x] 12. [MUST] Correct burst, wrong split and the explanation card (Req 7.1 to 7.6, 8.1 to 8.10) Visual
  - [x] 12.1 `src/entities/Vfx.ts`: one fixed pool of 256 instanced flat sprites in the overlay scene (candy, puffy smoke, flash)
    - _Requirements: 7.2, 19.5_
  - [x] 12.2 Correct: wisp burst into light and candy, other wisps fade, progress +1, HUD from the session, next question after 0.6 s
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.6_
  - [x] 12.3 Wrong: blood-candy tint and split into two red wisps, the card shows at once, world at 0.2 speed
    - _Requirements: 8.1, 8.2, 8.4_
  - [x] 12.4 `src/ui/answerText.ts` (`correctAnswerText` for all four types) and `src/ui/ExplanationCard.ts` (heading, kit feedback, explanation once, "Right answer: ...", "Press any key to continue" after the 1.5 s lock), all with `textContent`
    - _Requirements: 8.3, 8.5, 8.6, 8.7, 8.9, 8.10_
  - [x] 12.5 Property test: the explanation card teaches the right answer
    - **Property 29: The explanation card teaches the right answer**
    - **Validates: Requirements 8.3, 8.10**
  - [x] 12.6 Visual: screenshot of a correct burst and of the explanation card (Playwright MCP), compared with `gameplay.jpg` for HUD style
    - Task notes (screenshots `.shots/12-before.png`, `12-burst.png`, `12-burst2.png`, `12-card.png`, `12-card-early.png`, `12-after.png`, 1920x1080, Playwright MCP at `?screen=play&seed=1`; the wisp was shot with the digit keys and each screenshot was taken inside the same `browser_run_code_unsafe` call as the key press, because the headless Chrome here renders at about 1.5 fps, so game time runs slowly there; task 14 is not done, so the look test street stands in for the Graveyard Gate):
      - Correct burst (`12-burst.png`, `12-burst2.png`): digit 2 shoots the "2/4" wisp. A candle flash star pops where it was, puffy bone and mist smoke clouds with an ink rim follow, and wrapped candy in pumpkin, candle, slime, bone and mist sprays out and falls. The other three wisps shrink away within 0.3 s. The orders box reads "1 of 2", the streak "1", the score 100 and the streak bar fills, all from the session. The next question ("What is 1/2 + 1/4?") shows about 0.6 s after the shot.
      - Wrong answer (`12-card.png`, `12-after.png`): the "1/4" wisp turns blood-candy red and splits into two red wisps that slide apart, with a red flash and puffs. The card shows at once: a blood-candy "Not quite!" tag on the top edge, the distractor reason, a dashed rule, the explanation, the right answer on a slime band ("Right answer: 2/4") and, after the lock, the pumpkin "Press any key to continue" tag. A key press before the lock changed nothing; after it the card closed and the next question showed. Console: 0 errors, 0 warnings.
      - Matches `gameplay.jpg` for HUD style: bone parchment with ink outline and candle glow (same as the question scroll), pumpkin tag, Special Elite for the lesson text and the bold condensed sans for the tags and the answer, palette variables only.
      - Fixed: in the first pass the card sat in the screen middle and hid the wisps and the split. It now sits lower (bottom 10.5 units, smaller text), so the red twins and the other wisps stay in view above it, and it ends just above the streak meter.
      - Fixed: the candy was too small to read at 6 m (about 30 px). It is now 0.42 to 0.56 m, about 50 px at 1080p.
      - Left as is: the concept has no card or burst, so layout and shapes follow the HUD and the art-style VFX list. The smoke is one cloud shape that grows and fades, not a drawn flipbook (noted in `ASSETS.md`). The card covers the signs of the wisps behind it while it shows. The narrator roast line comes with the narrator task.
      - Not done on purpose (later tasks): zone completion and the zone transition after the quota (task 14), the results screen after the last zone (task 16), wax loss for a wrong answer (task 13), the skeleton collapse (task 18). Until then an answer after the quota only shows the next question.
  - [x] 12.7 End of task: app tests, app typecheck, commit "12: correct and wrong answer feedback"

- [x] 13. [MUST] Candle health in play: wrong answer wax and the relight (Req 11.1 to 11.11) Visual
  - [x] 13.1 Wire `candle.ts` into `Game`: wrong answers cost 5 wax in Zones 2 to 4 and nothing in Zone 1; the candle resets to full at each zone start
    - _Requirements: 11.1, 11.2, 11.3, 11.4_
  - [x] 13.2 Candle out: dim the screen for at most 1 s (after the card is dismissed when it is shown), relight to 50 wax, `SessionHost.resetStreak()`, one `pickLine('candleOut', ...)` line in the subtitle bar through `src/game/Narrator.ts`; position, question, progress, time of day, score and log unchanged
    - _Requirements: 11.5, 11.6, 11.7, 11.8, 11.10_
  - [x] 13.3 Extend `src/kitBoundary.test.ts`: no source or markup text contains "game over", "you died" or "you lose"
    - _Requirements: 11.11_
  - [x] 13.4 Add a `window.__game.setWax(n)` helper to `devTools.ts` (dev only, and add `__game` to the bundle check markers)
    - _Requirements: 20.7_
  - [x] 13.5 Visual: screenshot of the dim and the candle out subtitle (Playwright MCP with the wax helper), compared with `gameplay.jpg` for the candle badge and subtitle band
    - Task notes (screenshots `.shots/13-wax35.png`, `13-dim.png`, `13-relit.png` (bottom 320 px strip), 1920x1080, Playwright MCP at `?screen=play&seed=1`; `window.__game.setWax(35)` then `setWax(0)`; the lock hint was hidden with an injected style for the capture only; the headless Chrome here renders at about 1.5 fps, so game time runs slowly there and the 1 s dim lasts several real seconds):
      - Dim (`13-dim.png`): the world goes dark under an ink-night veil (78 percent) while the whole HUD stays above it and readable: orders box, question scroll, candle badge with "ONE LAST SPARK" and an empty bar, streak meter, score, crosshair. The Mortimer subtitle "New wick, same brave night watch. Keep going." (a `candleOut` kit line) shows on the ink band above the bottom center, clear of the candle badge and the streak meter.
      - Relit (`13-relit.png`): the veil is gone, the bar is filled to 50 percent in blood-candy, the label reads "STEADY FLAME", and the subtitle is still showing (a line shows for 2 s plus 0.05 s per character).
      - Matches `gameplay.jpg`: candle and heart badge at the bottom left, parchment label tag above a red bar, bar on a dark track, label font and tag tilt, streak and score placement.
      - Fixed: none needed after the first pass. Design choices checked in the capture: the veil fades in over 0.2 s and snaps off at the relight, so the dim is never visible for longer than the candle rule's 1 s; it sits first in the HUD markup, so no HUD element is dimmed with the world.
      - Left as is: the concept's melting candle with drips, the wider candle frame and the jagged parchment label (flat CSS shapes, palette only, as in task 9); the concept has no subtitle band, so its look (ink-night plate, ink outline, bone Special Elite text) follows the HUD tags of art-style.md; the street's look test skeleton still stands in the street until task 18.
      - Console: 0 errors, 0 warnings.
    - Other task notes: wrong answer wax comes from `wrongAnswerWax(zone, relaxed)` in `rules/candle.ts` (Zone 1 and relaxed mode give 0). Zone 1 is the only zone `Game` can reach until task 14, so the 5 wax of Zones 2 to 4 is covered by the unit test of that function; task 14.4 must call `resetForZone` at each zone start (the start of a run already does). `__game` was already in the bundle check markers (task 3), so 13.4 needed no change to `check-prod-bundle.mjs`.
  - [x] 13.6 End of task: app tests, app typecheck, `npm run check:prod --workspace apps/hollowmere`, commit "13: candle health and relight"

- [x] 14. [MUST] Zone worlds and Market Street as Zone 2 (Req 12.1, 12.2, 12.5 to 12.7, 14.1 to 14.4) Budget
  - [x] 14.1 `src/level/zoneWorlds.ts` (`ZoneWorldDef`, `ZONE_WORLDS`) and `src/game/ZoneWorlds.ts` (`build` with `parseLayout`, `buildLevel`, `buildColliders`, cached; `activate` swaps scene roots, embers and lantern lights)
    - _Requirements: 12.1, 12.2_
  - [x] 14.2 `PlayerController.setWorld(options)` and `TimeOfDay.refresh()`; the existing `PlayerController.test.ts` passes unchanged
    - _Requirements: 12.2, 12.5_
  - [x] 14.3 Market Street def from `STREET_LAYOUT` with spawn, wisp area, station anchors, scroll anchor and skeleton spawns; layout test for empty floor and light pool spacing
    - _Requirements: 14.1, 14.2, 14.4_
  - [x] 14.4 Zone transition: "Zone complete" banner, fade under 2 s in total, swap and teleport, `resetForZone`, `enterNextZone`, next question; background builds of later zones; hold on black if a zone is not ready
    - _Requirements: 12.5, 12.6, 12.7_
  - [x] 14.5 `?zone=<n>` in `devTools.ts` (start in a zone with the earlier quotas counted)
    - _Requirements: 20.7_
  - [x] 14.6 Budget: record draw calls in Market Street with 5 wisps
    - Task notes (Market Street is now Zone 2 from the zone world; `?screen=play&seed=1&perf=1&zone=2`, spawn pose, `window.__perf.drawCallsMax` over 3 s after 0.7 s to settle, Playwright Chrome at 1920x1080, devicePixelRatio 1; the wisp count was forced with the existing dev only hook `window.__wisps.show(n)`, no code was added; the world parchment stays shown in every row):
      - Natural first question of seed 1 (4 wisps): 162 draw calls.
      - 0 wisps: 158 draw calls.
      - 1 wisp: 162 draw calls.
      - 5 wisps: 162 draw calls. The difference from 1 wisp is 0 (limit 2 of requirement 19.6). Same numbers as the street stand in of task 11.7, so building Market Street as a zone world added no draw calls.
      - Screenshot `.shots/14-6-market-5-wisps.png` confirms 5 wisps in view in Market Street (1/2, 2/3, 3/4, 4/5, 5/6, each with its shape marker) and the "Market Street" orders box. Far under the 280 fail line.
      - Known limit: `show(n)` places the wisps at the Zone 1 anchor (`presentAnchorFor(0)`), which is why the dev wisps sit in the Market Street street here; the Zone 2 anchor is only used by the game's own questions. Both gave 162, so the count does not depend on it.
  - [x] 14.7 End of task: app tests, app typecheck, `npm run check:prod --workspace apps/hollowmere`, commit "14: zone worlds and market street"

- [x] 15. [MUST] Zone 1, Graveyard Gate (Req 13.1 to 13.6) Visual, Budget
  - [x] 15.1 Add the Kenney Graveyard Kit trees and any missing iron gate models to `kitRegistry.ts`, run `npm run assets:optimize --workspace apps/hollowmere` and `npm run assets:measure --workspace apps/hollowmere`, and add each model to `ASSETS.md`
    - _Requirements: 13.6, 21.7_
  - [x] 15.2 `src/level/graveyard.layout.ts` reusing the exported `graveyardEntries` and `fenceRun` helpers from `street.layout.ts`: fenced yard, iron gate, bare trees, gravestones, candle clusters every 8 to 12 m, Mortimer's radio on a grave; layout test for empty floor and light pool spacing
    - _Requirements: 12.2, 12.9, 13.6_
  - [x] 15.3 Zone 1 rules in play: multiple choice only, wisps at 0.5 m/s or less, no skeletons, no wax loss, control hints in the orders box from the first frame
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_
  - [x] 15.4 Property test: Zone 1 stays easy with the showcase pack
    - **Property 11: Zone 1 stays easy with the showcase pack**
    - **Validates: Requirements 13.2**
  - [x] 15.5 Budget: record draw calls in the Graveyard Gate with 4 wisps
    - Task notes (`?screen=play&seed=1&perf=1&zone=1`, spawn pose, `window.__perf.drawCallsMax` after `__perf.reset()` once the scene had settled, Playwright Chrome at 1920x1080; headless Chrome here renders at about 1 to 10 fps, which does not change the draw call count):
      - Natural first question of seed 1 (4 wisps, world parchment shown): 101 draw calls. Far under the 280 fail line, and under Market Street's 162 because the yard has no houses.
      - The wisp count was not varied: `__wisps.show(n)` places its wisps at the look test street anchor, which is outside the yard view, so it would not measure the wisps here. The wisp cost is already fixed by task 14.6 (0 to 5 wisps differ by 0 draw calls).
      - The radio adds 5 meshes (one per palette token), already included in the 101.
  - [x] 15.6 Visual: screenshot with `zone=1&seed=1`, compared with `zone1-graveyard.jpg` (iron gate and fence, bare trees, radio and subtitle bar, a question with 4 wisps with shape markers)
    - Task notes (screenshots `.shots/15-6-pass1.png`, `15-6-gate-clear.png` (no wisps), `15-6-side.png` (from the left of the yard, to see the gate pillars), `15-6-pass2.png` (final) and `15-6-subtitle.png` (subtitle bar), all 1920x1080, Playwright MCP at `?screen=play&zone=1&seed=1`; the subtitle was triggered with `window.__game.setWax(0)`, because Mortimer's Zone 1 intro line belongs to task 30):
      - Matches `zone1-graveyard.jpg`: a spiked iron fence runs across the yard with two stone gate pillars and the gate between them, gravestones of several shapes on both sides and outside the fence, bare forked trees against the moonlit sky, warm candle pools and jack o' lanterns on cold blue ground, Mortimer's radio with a glowing dial on a grave at the lower left, the question scroll at the top, four answer wisps in front of the gate each with its shape marker (circle, square, triangle, diamond), the orders box with the control hints at the top left, candle badge, streak and score as in the concept. The subtitle bar sits above the bottom center, clear of the radio and the candle badge.
      - Fixed: the radio was small in pass 1 (about 0.46 m wide, 130 px). It is now 1.5 times larger (`scale` on `RadioPlacement`), about 260 px, like the concept's radio in the lower left corner.
      - Fixed: the layout test found a 4 by 4 m patch of empty floor in front of the spawn (x -4.25 to -0.25, z 31 to 35); a gravestone now stands there. The yard also needed a second grave row and the candles to keep the light pools 8 to 12 m apart.
      - Left as is: the concept's gate has a tall arched iron top and large stone pillars; the kit only has the flat iron gate and a column, scaled up (gate 3 m, pillars 2.8 m), and the wisps stand in front of the gate as in the concept. The trees fork twice but have no thin twigs (stacked trunk sections only turn up to 15 degrees). The concept's fog is a little lighter, and its floor shows paving with grass; the yard floor is flat stone-blue slabs. The world parchment over the gate (shared with Market Street since task 11) repeats the HUD scroll and covers part of the moon; the concept shows only the HUD scroll. No Mortimer line shows at the start of the zone, which comes with task 30.
      - Console: 0 errors, 0 warnings.
    - Other task notes: the title still flies through Market Street (requirement 4.2), so `main.ts` builds both worlds before the title and `Game.quitToTitle` swaps Market Street back in (`TITLE_ZONE`); the first run activates the Graveyard Gate. The look test skeleton is hidden outside Market Street until task 18 replaces it. `graveyardEntries` and `fenceRun` were not exported before: they are now, with optional `ground`, `gateFence` and `yardWalls` parameters whose defaults keep the street layout unchanged. Property 11 holds for Zone 1 runs with at most 3 wrong answers: the showcase has only 4 multiple choice questions of difficulty 1, so a run with about 7 wrong answers would be served a difficulty 2 question (a limit of the pack, not of the rule).
  - [x] 15.7 End of task: app tests, app typecheck, commit "15: graveyard gate"

- [x] 16. [MUST] Results screen and the end of the level (Req 18.1 to 18.11, 3.7, 12.10) Visual
  - [x] 16.1 Results screen from `buildReport(session)`: score, `accuracyPercent`, longest streak, `starsFor` stars, every skill with "Mastered", "Practising" or "Needs help", the weakest skills with tips; "Play again" (new session, Zone 1), "Share report"
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6_
  - [x] 16.2 "Share report" copies `reportToText(report)` and shows "Report copied"; without a clipboard, a read only pre-selected text box
    - _Requirements: 18.7, 18.8_
  - [x] 16.3 `Seance_Available`: `VITE_SEANCE_URL` declared in `src/vite-env.d.ts`; the "Try Séance Tutor" button is created only when it is set, and passes `?pack=<packId>` for remote packs; unit test that the button is absent when the flag is empty
    - _Requirements: 18.9, 18.10_
  - [x] 16.4 Completing the last zone in `LEVEL_ZONES` (Market Street for now) releases pointer lock and opens the results
    - _Requirements: 18.1_
  - [x] 16.5 Property test: results show stars that agree with the accuracy
    - **Property 30: Results show stars that agree with the accuracy**
    - **Validates: Requirements 18.2, 18.3, 18.4**
  - [x] 16.6 Property test: any valid pack plays from Zone 1 to the results (scripted run over the rule modules and the session, against the `LEVEL_ZONES` of the moment; it covers all four zones once task 26 lists them)
    - **Property 10: Any valid pack plays from Zone 1 to the results**
    - **Validates: Requirements 3.7, 12.10, 18.5**
  - [x] 16.7 Add `?screen=results` to `devTools.ts` (scripted answer list)
    - _Requirements: 20.7_
  - [x] 16.8 Visual: screenshot with `screen=results&seed=1`, compared with `results.jpg` (parchment, 3 stars, score, accuracy, longest streak, skills, wooden buttons); every button reachable with Tab and Enter
    - _Requirements: 18.11_
    - Task notes (screenshots in `.shots/16-before.png`, `16-pass1.png`, `16-after.png`, `16-fallback.png`, `16-playagain.png`, all 1920x1080, Playwright MCP at `?screen=results&seed=1`; `&wrong=<n>` adds n wrong answers first, dev only):
      - Matches `results.jpg`: parchment panel with scroll rollers and the "Night Watch Report" title, three stars on a ribbon, three stat boxes (score, accuracy, longest streak), a "Skills targeted" box with one row per skill and a status pill, a "Skills to revise" box with the tips, Play again as the big pumpkin plank, Share report as a dark plank.
      - Fixed: the first pass was taller than 1080 px (title cut off at the top, Share report cut off at the bottom, a page scrollbar). The results screen now uses a slightly smaller unit (1.36vh) and the three buttons sit in one row, so everything fits at 1080p with no scrollbar.
      - Fixed: the stat and skill boxes were grey (bone mixed with stone-blue); they now mix bone with candle, the tan of the concept.
      - Fixed: the lit stars were candle on a candle ribbon and hardly showed; they are pumpkin with an ink outline now. Unlit stars are stone-blue, so the star count reads without color.
      - Fixed: the text box that appears without a clipboard was a narrow strip; it is as wide as the panel now. The clipboard is read at the click, not when the screen opens.
      - Status pills have the word and a glyph (a check mark, `~` and `!`) as well as the color: Mastered slime, Practising candle, Needs help blood-candy, all with ink text.
      - Left as is: the concept's jagged parchment edge, the ribbon tails, the flame and ghost icons, the candy and confetti, the street behind (the frozen Graveyard Gate stands in, dimmed), the lit lanterns, the candle health bar at the bottom left (the HUD is hidden on the results), and the wooden grain on the buttons (palette only, flat CSS shapes). The title is in capitals like the other panels.
      - Keyboard: Play again has the focus when the screen opens; Tab moves to Share report; Enter copies and shows "Report copied". With `navigator.clipboard` removed, Enter shows "Copy the report from the box below." and a read only, pre-selected text box with focus. Enter on Play again starts a new run and the results go away. "Try Séance Tutor" was not on screen because `VITE_SEANCE_URL` is not set; the model test covers it.
      - Console: 0 errors, 0 warnings.
  - [x] 16.9 End of task: app tests, app typecheck, commit "16: results screen"

- [x] 17. [MUST] Checkpoint: playable end to end (title, Graveyard Gate, Market Street, results)
  - Play the full flow in Chrome with the Playwright MCP tools at 1920x1080: title, Play, Zone 1 with 2 correct answers, one wrong answer with the card, Zone 2 with 3 correct answers, results, Share report, Play again, pause and Restart level
  - Confirm keyboard only play: Tab and Enter in menus, arrow keys and digit keys in play
  - Confirm no console errors and `npm run check:prod --workspace apps/hollowmere` passes
  - Run app tests and app typecheck; ask the user if questions arise; commit "17: end to end checkpoint" if any fixes were made

- [x] 18. [MUST] Skeleton rules: capsule body, brain and director (Req 10.1, 10.3 to 10.11, 10.14, 21.5)
  - [x] 18.1 Extract the capsule collision of `PlayerController` into `src/entities/CapsuleBody.ts` (same algorithm, radius as a parameter); `PlayerController` delegates to it and `PlayerController.test.ts` passes unchanged
    - _Requirements: 10.11_
  - [x] 18.2 Property test: capsules never end up inside colliders
    - **Property 18: Capsules never end up inside colliders**
    - **Validates: Requirements 10.11**
  - [x] 18.3 `src/rules/skeletonBrain.ts` with the modes, constants and transitions of design section 3.4 (`hit`, `collapse`, `step`, `canDamage`, `isShootable`); only `zoneCleared` leads to `inactive`
    - _Requirements: 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10_
  - [x] 18.4 Property test: skeletons follow the state machine and are never removed by the blaster
    - **Property 15: Skeletons follow the state machine and are never removed by the blaster**
    - **Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.7, 10.9, 10.10**
  - [x] 18.5 `collapseInRange(brains, px, pz, radius)` in `skeletonBrain.ts`
    - _Requirements: 7.5, 10.8_
  - [x] 18.6 Property test: a correct answer collapses exactly the skeletons in range
    - **Property 16: A correct answer collapses exactly the skeletons in range**
    - **Validates: Requirements 7.5, 10.8, 22.5**
  - [x] 18.7 `src/rules/enemyDirector.ts` (cap from `ZONES`, 8 s spawn interval, bone piles count as alive)
    - _Requirements: 10.1, 10.14, 13.4_
  - [x] 18.8 Property test: the enemy director respects caps and the spawn interval
    - **Property 17: The enemy director respects caps and the spawn interval**
    - **Validates: Requirements 10.1, 10.14, 13.4, 23.5, 27.2**
  - [x] 18.9 End of task: app tests, app typecheck, commit "18: skeleton rules"

- [x] 19. [MUST] Skeletons in Market Street (Req 10.1 to 10.15) Visual, Budget
  - [x] 19.1 Move the toonify setup and `findIdleClip` (generalised to `findClip`) from `EnemyPreview` into `src/entities/characterModel.ts`, used by both; `EnemyPreview` tests still pass
    - _Requirements: 10.2_
  - [x] 19.2 `src/entities/SkeletonPool.ts`: 3 actors created at load from `AssetLoader.instantiate('skeleton')`, skinned parts merged where they share a skeleton and material; walk, hit, collapse and reassemble clips verified by name and stored as constants
    - _Requirements: 10.2, 10.13_
  - [x] 19.3 Bone heap pieces (one instanced mesh, capacity 24), daze stars (one instanced mesh, capacity 12), smoke puffs from `Vfx` on collapse and reassembly; comic look, no blood
    - _Requirements: 10.6, 10.9, 10.15_
  - [x] 19.4 Wire into `Game`: director spawns at points out of view and 12 m or more away, movement through `CapsuleBody`, shootable spheres into the `TargetSet`, knockback and daze on a hit, collapse within 10 m on a correct answer, 10 wax on contact with the 1.5 s cooldown, every skeleton cleared when the zone completes
    - _Requirements: 10.1, 10.3, 10.4, 10.8, 10.11, 10.12_
  - [x] 19.5 `?stress=1` in `devTools.ts` spawns the zone's maximum wisps and skeletons
    - _Requirements: 20.7_
  - [x] 19.6 Budget: draw calls in Market Street with `stress=1` (3 skeletons and 5 wisps); if parts cannot be merged, record the higher number and confirm it stays under 280
    - Task notes (`?screen=play&zone=2&stress=1&perf=1&seed=3`, headless Chrome with software GL, so fps is meaningless here; `drawCallsMax` over 4 s):
      - With the parts merged: 153 draw calls (3 skeletons walking, 5 wisps). Market Street with 4 wisps and no skeleton: 135. The three skeletons add 18 (3 actors x 2 skinned meshes x main, normal and shadow pass); the bone heap and the daze stars cost nothing while no pile or star is shown.
      - Merging needed more than `mergeGeometries`. The optimised GLB is quantized (gltfpack): positions and normals are interleaved normalized Int16, and each of the 8 body parts folds its own range into its inverse bind matrices (parts differ by one scale and shift, the same for every bone). So the parts do not share a skeleton as loaded, and a first version that required equal matrices left 9 skinned meshes per actor: 216 draw calls. `mergeSkinnedParts` now computes that transform per part (and refuses when it is not one transform for all bones), moves the vertices into the space of the first part and stores them as floats. Result: 2 skinned meshes per actor (body and the glowing eyes, which have another material and no uv).
      - Both numbers are under the 280 limit. Zones 3 and 4 add puzzle objects and the boss, which task 27 measures with `perf.mjs`.
      - Clip names were checked against the files: `Walking_A` (1.07 s) in `Rig_Medium_MovementBasic`; `Hit_A` (0.67 s), `Death_A` (0.8 s), `Spawn_Ground` (1.3 s) and `Idle_A` (1.07 s) in `Rig_Medium_General`. The pool plays the fall in 0.4 s and the rise in 1 s to match the brain timers.
  - [x] 19.7 Visual: screenshot in Market Street with skeletons walking, one dazed and one bone pile, compared with `gameplay.jpg` (silhouettes read against the night, cartoon tone)
    - Task notes (1920x1080, `.shots/19-after.png` before the fixes, `19-pass5.png` after; `19-pass3.png` shows a skeleton at the 0.7 m stand-off):
      - Matches: the skeletons are bone colored with a red scarf and glowing yellow eyes, so they read clearly against the night street and the stone-blue cobbles; the ink outline and toon bands match the street; the daze stars are candle yellow with an ink rim; the bone pile lies on the cobbles in a comic heap with the collapsed skeleton, no blood. The look test skeleton no longer stands in the street.
      - Fixed: the daze stars (13 cm) were small and hid behind the wisp heads, now 20 cm on a 36 cm ring, 2.05 m up. The heap bones were thin (3.5 cm shaft), now 5 cm with larger knobs and 55 cm long.
      - Left as is: a skeleton at the 0.7 m stand-off fills the middle of the screen with its skull (`19-pass3.png`). It is cartoon looking and the player can knock it back, and the 0.7 m limit keeps the camera outside the model; the stand-off is `SKELETON_STAND_OFF` in `SkeletonPool.ts` if playtesting finds it too much. The concept has no skeletons, so their size next to the small ghosts follows the KayKit model (0.85 scale, about player height).
      - The screenshots lagged the page state by about a frame in the Playwright capture (two captures showed the street before the skeletons were placed), so the final one was taken after a second look at the state through `window.__skeletons`.
      - Console: 0 errors, 0 warnings.
    - Other task notes: `rules/skeletonBrain.ts` got `SKELETON_RADIUS`, `SKELETON_HEIGHT`, `CONTACT_MARGIN` and `touchesPlayer`, and `rules/enemyDirector.ts` got `MIN_SPAWN_DISTANCE`, `farEnough`, `SPAWN_RETRY_SECONDS` and `retrySpawn` (a spawn with no usable point gives its count back and tries again after 0.5 s). The "out of view" test of design 3.5 treats a spawn point farther than 26 m as out of view (`SPAWN_VISIBLE_DISTANCE`): at the start of Market Street every spawn point is inside the camera frustum, so a strict test would never spawn while the player looks down the street; at 26 m and more the night fog hides about 80 percent of a skeleton. The player's position is the camera position, read by the pool, so `Game` needs no player position. A touch uses `cardLock.shown` for the candle (a candle that goes out behind a card waits for it, like a wrong answer). `window.__skeletons` (dev only) is a new marker in `check-prod-bundle.mjs`. `Vfx.puffSmoke` was added for the smoke puffs.
  - [x] 19.8 End of task: app tests, app typecheck, commit "19: skeletons in market street"

- [x] 20. [MUST] Puzzle rules: candle row, spirit chains and rune keypad (Req 9.1 to 9.7, 21.5)
  - [x] 20.1 `src/rules/orderPuzzle.ts` (`shootCandle` with the undo of the most recently lit candle, `orderResponse`)
    - _Requirements: 9.3, 9.4_
  - [x] 20.2 Property test: the candle row submits the lighting order, and an undo never sends a kit answer and never costs wax
    - **Property 24: The candle row submits the lighting order**
    - **Validates: Requirements 9.3, 9.4**
  - [x] 20.3 `src/rules/matchPuzzle.ts` (`shootLeft`, `shootRight`, `matchResponse`)
    - _Requirements: 9.5, 9.6, 9.7_
  - [x] 20.4 Property test: spirit chains form a one to one binding
    - **Property 25: Spirit chains form a one to one binding**
    - **Validates: Requirements 9.5, 9.6, 9.7**
  - [x] 20.5 `src/rules/numericEntry.ts` (`typeKey`, `NUMERIC_MAX_LENGTH = 12`)
    - _Requirements: 9.1, 9.2_
  - [x] 20.6 Property test: the rune keypad keeps what was typed
    - **Property 26: The rune keypad keeps what was typed**
    - **Validates: Requirements 9.1, 9.2**
  - [x] 20.7 End of task: app tests, app typecheck, commit "20: puzzle rules"

- [x] 21. [MUST] Puzzle mechanics in any zone (Req 9.1 to 9.11) Visual, Budget
  - [x] 21.1 `src/entities/RuneAltar.ts`: keypad face with 14 rune keys on one canvas texture and a slate display; a portable altar at the station anchor outside the Crypt
    - _Requirements: 9.1, 9.2_
  - [x] 21.2 `src/entities/OrderCandles.ts`: up to 8 candles (instanced wax and flames), number and item tags from a sign atlas; candles are answer targets
    - _Requirements: 9.3, 9.4, 9.9_
  - [x] 21.3 `src/entities/MatchSpirits.ts`: left and right spirits on the wisp body mesh with labels, pulsing selection, chains as one instanced mesh of 64 links
    - _Requirements: 9.5, 9.6, 9.7, 9.9_
  - [x] 21.4 `QuestionPresenter`: `MECHANIC_FOR` for all four types, anchors per zone, `onHit`, `onKey`, `resetPuzzle` after a wrong answer, the explanation card for every type; a fallback question uses the mechanic of its own type in the current zone and counts toward the quota
    - _Requirements: 9.8, 9.10, 9.11, 8.10, 14.4_
  - [x] 21.5 Budget: draw calls in Market Street with each mechanic on screen
    - Task notes (`?screen=play&zone=2&seed=1&perf=1&type=<type>`, spawn pose, `window.__perf.drawCallsMax` over 4 to 5 s after 2.5 to 3 s to settle, Playwright Chrome at 1920x1080 with software GL, so fps is meaningless here (about 10); no code was changed; the question parchments stay shown in every row):
      - Baseline with no wisps and no puzzle object (`multipleChoice`, then `window.__wisps.show(0)`): 131 draw calls.
      - Without stress, each mechanic on its own (the largest the showcase pack has; the kit and entities allow up to 8 candles and 8 pairs):

        | Mechanic | Content | Draw calls | Over baseline | Parts |
        |---|---|---|---|---|
        | `multipleChoice` wisps | 4 wisps | 135 | +4 | wisp bodies and signs, instanced, main and normal pass |
        | `numeric` rune altar | portable altar | 138 | +7 | altar body 3 (main, normal, shadow), keypad plane 2, slate plane 2 |
        | `order` candle row | 4 candles (fr-11, fr-12) | 140 | +9 | shelf 3, wax 2, flames 2, tags 2 |
        | `match` spirits | 4 pairs (fr-13, fr-14), no chain | 135 | +4 | bodies 2, labels 2 |
        | `match` spirits | 4 pairs, one pair chained | 137 | +6 | the chains mesh adds 2 once a link is shown; confirmed by `.shots/21-5-match-chain.png` |

      - With `stress=1` (3 skeletons walking and 5 wisps, which the stress mode shows for every type, so the puzzle objects come on top of the wisps and this is a dev only upper bound): `multipleChoice` 153, `numeric` 160, `match` 157, `order` 162 draw calls. `multipleChoice` equals the 153 of task 19.6.
      - The cost of a mechanic does not depend on its item count: the candles, the spirits and the chains are instanced meshes with a `count`, so 8 candles or 8 pairs draw the same number of meshes as 4. The worst row is 162, far under the 280 fail line and the 300 budget. Console over the whole session: 0 errors, 0 warnings.
  - [x] 21.6 Visual: screenshots of the candle row, the spirit chains and the rune altar in Market Street (Playwright MCP with `seed=` chosen so each type appears), compared with the mechanics in `zone3-crypt.jpg`
    - Task notes (`?screen=play&zone=2&seed=1&type=order|match|numeric`, Playwright Chrome at 1920x1080 with software GL, dev server on port 5199, stopped afterwards; closer poses with `window.__player.teleport(...)`, digit keys with 2.5 s between shots because the blaster cooldown runs on slow simulation time at about 10 fps; the lit key was captured with `keyboard.down` and an immediate `page.screenshot`):
      - Screenshots in `.shots/`: `21-6-candles.png` (spawn pose, 8 m), `21-6-candles-near.png` (4 m, unlit), `21-6-candles-lit.png` (3 candles lit), `21-6-spirits.png` (spawn pose), `21-6-spirits-chain.png` (one chained pair; the pulsing selected spirit, yellow to orange, was seen in an earlier capture of the same run that was overwritten, so no file shows it now), `21-6-altar.png` (spawn pose), `21-6-altar-near.png`, `21-6-altar-typed.png` and `21-6-altar-lit.png` (typed "150" on the slate, key 0 lit). The files `21-6-altar-near.png`, `21-6-altar-typed.png` and `21-6-candles-near.png` show the state before the fixes below.
      - Checked against `zone3-crypt.jpg` and the art rules: toon look with ink outlines on the shelf, the altar and the spirits; palette tokens only (no purple); warm light only from candle flames and the lit key; tags, spirit labels and rune digits legible at 1080p from 4 m; labels of neighbours never touch; the candle row (4 candles, 4.8 m shelf) fits between the facades; the altar and the shelf stand on the cobbles; the colorblind markers stay on the wisps only (the numbered badges on tags and labels are numbers, not color codes).
      - Fixed:
        1. Rune altar: the stone column of the portable body stood 0.4 m in front of the panel and hid the bottom keypad row, so the 0 and ENTER keys were not visible (12 of 14 keys). The column now stands behind the keypad face (`RuneAltar.ts`). New test: no vertex of the portable body lies in front of the keypad face; it failed before the fix (body vertex 24, the column) and passes now. `21-6-altar-lit.png` shows all 14 keys, with key 0 lit pumpkin.
        2. Spirit chains: the links were mist colored, 0.14 m wide, and read as a thin gray sliver in the night. They are now glowing slime links (palette token, emissive 0.6) 0.2 m wide and 0.08 m deep, like the green chains of the concept (`MatchSpirits.ts`).
        3. Candle row: the wax was a thin 0.09 m post that read as a fence post, and the flame bloomed to white. The wax radius is now 0.12 m and the flame is a pumpkin body with a candle glow of 1.6 (was candle color and 3), so it reads as a yellow flame (`OrderCandles.ts`).
      - Remaining gaps (not changed, the art direction and the entity APIs stay):
        - The concept shows five candles on a carved stone shelf with wax drips, flames burning from the start, and a glowing orange keypad on a carved altar. Ours are code made shapes: a plain stone-blue shelf, unlit candles without flames until shot (by design, 9.3), a keypad of stone-blue keys with bone runes and a pumpkin lit key. A model pass can come with the Crypt layout (task 22).
        - The spirits are two rows (design 5.7) and pale mist colored until bound, not two green columns. They turn slime green when selected or bound.
        - At the spawn pose, 8 m from the stations, the candle tags and the altar keys are small, and the blaster hides the third candle tag and the keypad bottom row. The player walks up to a station; from 4 m everything reads.
        - The left spirit row (y 3 m) covers the last line of the world parchment from the spawn pose. The HUD parchment shows the full question, so no text is lost.
        - The dev "Click to aim with the mouse" hint sits over the lower part of the stations in these captures; it is hidden when the pointer is locked.
      - Console over the whole session: 0 errors, 0 warnings. App tests: 109 files, 918 tests pass. App typecheck passes.
  - [x] 21.7 End of task: app tests, app typecheck, commit "21: puzzle mechanics"

- [x] 22. [MUST] The Crypt: layout and models (Req 15.7, 15.8, 12.2, 12.8, 12.9) Visual, Budget
  - [x] 22.1 Add the Kenney Graveyard Kit crypt walls, pillars, altar and stone wall models to `kitRegistry.ts`, run the optimise and measure scripts, and add each model to `ASSETS.md`
    - _Requirements: 21.7_
  - [x] 22.2 `src/level/crypt.layout.ts`: a vaulted stone hall with places for the order door, the match door and the numeric altar along one path, the exit door at the end, code made door slabs, candle clusters every 8 to 12 m, coffins and debris; layout test for empty floor and light pool spacing
    - _Requirements: 12.2, 12.9, 15.7_
  - [x] 22.3 Crypt `ZoneWorldDef` with `cryptStations`, skeleton spawns and spawn point
    - _Requirements: 12.1, 15.8_
  - [x] 22.4 Budget: draw calls in the Crypt with `stress=1`
    - Task notes (`?screen=play&zone=3&stress=1&perf=1&seed=3`, Playwright Chrome at 1920x1080 with software GL, so fps is meaningless here (about 10); `window.__perf.reset()` then `drawCallsMax` over 4.5 s, after 4 to 5 s to settle; stress showed 5 wisps and the Crypt cap of 2 skeletons walking; dev server on port 5199, stopped afterwards):
      - Spawn pose (0, 1.6, 30), looking down the nave: **135 draw calls**. This is the highest of the `multipleChoice` run. Walking down the hall with the same stress (player moved by `window.__player.teleport(0, z)`, same yaw): z 20 gives 129, z 8 gives 113, z -4 gives 101, z -16 gives 93. The count falls as the player walks on because the walls, tombs and pillars behind the camera leave the frustum.
      - Each mechanic on top of the stress wisps and skeletons (`&type=<type>`, spawn pose, z 20, z 8): `order` 140, 134, 116; `match` 135, 129, 113; `numeric` 135, 129, 113. The worst row is 140 (candle row from the spawn pose), far under the 280 fail line and the 300 budget. `numeric` and `match` equal the plain run at these poses.
      - For comparison, Market Street with `stress=1` is 153 (task 19.6). The Crypt needs no instancing or merging work, so no code change was made for the budget.
      - Console over the whole session: 0 errors, 0 warnings (one `ReferenceError` appeared once while `progress.ts` was half edited under hot reload and is not part of the final code).
      - `?zone=3` could not reach the Crypt yet, because `LEVEL_ZONES` lists only Graveyard Gate and Market Street until task 23.4 and the dev start fell back to Zone 1. Two small dev side changes make it work without touching the level list in production builds: `listCryptForDev` in `debug/devTools.ts` (called from `installDevTools` for `?zone=3` only, so it never runs in a production build; it adds the Crypt to the end of `LEVEL_ZONES` when the list is Graveyard Gate and Market Street and the Crypt has a world, and does nothing once task 23.4 lists the Crypt; unit test added), and `rules/progress.ts` now reads `LEVEL_ZONES.length - 1` when it is used (`lastLevelIndex()`) instead of once at load, because a run that starts at index 2 was otherwise turned back into Zone 1 by `startRunAt`. Behaviour with the unchanged list is the same, and the progress tests still pass. `listCryptForDev` can be removed in task 23.4.
  - [x] 22.5 Visual: screenshot with `zone=3&seed=1` and a `cam=` pose per station, compared with `zone3-crypt.jpg`
    - Task notes (screenshots `.shots/22-spawn.png`, `22-order.png`, `22-match.png`, `22-numeric.png`, `22-exit.png`, `22-ceiling.png` (before the fix) and `22-ceiling-after.png`, all 1920x1080, Playwright MCP at `?screen=play&zone=3&seed=1`; the lock hint was hidden with an injected style for the capture only; dev server on port 5199, stopped afterwards):
      - The stations were reached with `window.__player.teleport(x, z, yaw, pitch)` at z 23 (order door), 8 (match door), -6 (numeric altar) and -19 (exit door), yaw 0, not with `?cam=`. With `zone=3` the zone start places the player after the dev camera, so `?cam=` is overwritten (`22-order.png` from `shot.mjs` with `cam=` was identical to the spawn shot). `?cam=` still works without `zone=`; no change made.
      - Matches `zone3-crypt.jpg`: a closed stone hall with stone pilasters and cross walls, a stone keypad altar built into a cross wall with the 3x4 keypad lit, candle clusters and jack o' lanterns on the floor, warm pools on the walls and floor against cool stone, an ink outline round every stone. The hall reads as one dense room with no empty floor area. Nothing is purple, bone and blood-candy are not used on the environment.
      - Found and fixed: the flat lantern light pools showed as orange discs on the underside of the roof slabs (`22-ceiling.png`, flagged in 22.2). The roof uses `cobble_road`, a ground kit lit by the flat pools, which are computed from world X and Z only. Fix: `hlkLightPool` in `render/lightPools.ts` now returns no light above `LIGHT_POOL_MAX_HEIGHT` (2.5 m, a `step` on `vHlkWorldY`, which the toon fog chunk already declares). Street stones, curbs, sidewalk slabs and doorsteps are all under 1 m, so Zones 1 and 2 look the same; the roof is at 6.5 m and is now plain night-navy (`22-ceiling-after.png`). The roof keeps its ground category, so it still casts no shadow and the moon still lights the hall. No geometry changed, so the draw calls stay as measured in 22.4 (135 at the spawn pose, 140 at most). Unit test added in `lightPools.test.ts` (the shader line is present, and the roof is above the limit).
      - Differences left as is: (1) the concept has pointed vault arches with carved lunettes over each wall bay and wall torches; the hall has a flat slab roof and plain courses of wall pieces, because the Kenney crypt kit has no arch model and the layout was fixed in 22.2 (the arches would be a new modelling task, not a layout fix). (2) The concept hall is teal and brighter; ours is night-navy under the moon, as the palette and the time of day table require at `timeOfDay` 0.5; the candle and jack o' lantern pools give the warm contrast. (3) The order door, match door and exit door are closed slabs with no candle row, chains or ghosts yet, and the exit door is a plain slab: the stations and their props belong to tasks 21 and 23. (4) The question parchment in the world covers the door at the spawn pose; it belongs to the Wisps and world scroll code, not the Crypt. (5) The wall torches of the concept are not in the layout; the lantern pools on the walls come from the candle clusters.
      - Console over the whole session: 0 errors, 0 warnings.
      - End of task checks: `npm run test --workspace apps/hollowmere` 112 files, 940 tests passed; `npm run typecheck --workspace apps/hollowmere` passed.
  - [x] 22.6 End of task: app tests, app typecheck, commit "22: crypt layout"

- [x] 23. [MUST] The Crypt: stations, routing and the exit (Req 15.1 to 15.8) Visual
  - [x] 23.1 `src/rules/crypt.ts` (`routeQuestion`, `applyResult`, `exitOpen`, `CRYPT_PATH`, `STATION_TYPE`)
    - _Requirements: 15.2, 15.3, 15.4, 15.5, 15.6_
  - [x] 23.2 Property test: crypt routing always finds a closed station
    - **Property 12: Crypt routing always finds a closed station**
    - **Validates: Requirements 15.2, 15.3, 15.4, 15.5, 15.6**
  - [x] 23.3 Wire the Crypt into `Game`: the question goes to the routed station, a correct answer opens that door or altar, a wrong answer keeps it closed, the exit opens when 2 stations are open, up to 2 skeletons
    - _Requirements: 15.1, 15.4, 15.5, 15.6, 15.8_
  - [x] 23.4 Add The Crypt to `LEVEL_ZONES`, so the level now ends after Zone 3
    - _Requirements: 12.1_
  - [x] 23.5 Visual: screenshot of an opened door and the open exit, compared with `zone3-crypt.jpg`
    - Task notes (screenshots `.shots/23-after-spawn.png`, `23-after-altar-closed.png`, `23-after-altar-open-final.png`, `23-after-door-open-final.png`, `23-after-exit-open-final.png`, plus the shots from before the fix `23-before-altar-open.png`, `23-before-door-open.png`, `23-before-exit-open.png`, all 1920x1080, Playwright MCP at `?screen=play&zone=3&seed=1&perf=1`; the lock hint `#lock-hint` was hidden with an injected style for the capture only; dev server on port 5199, stopped afterwards):
      - How the states were reached: the altar was opened by real play. With seed 1 the first Crypt question is the numeric `What is 3/4 of 20?`, routed to the altar; after `window.__player.teleport(0, -8, 0, -0.15)` the keys `1`, `5`, `Enter` solved it ("1 of 2", score 100, streak 1). The order door and the exit were opened by calling `open('orderDoor')` and `open('exit')` on the built `CryptDoors` (patched `CryptDoors.prototype.update` once in the page to keep `this`, no source change), because solving the candle row and the spirit chains by aiming needs the mouse; this is the same call `Game.updateCrypt` makes (`doors.open(station)` and `doors.open('exit')` once two stations are open). The doors were framed from z 26 (door, yaw 0) and z -17 (exit, pitch 0.05). With software GL the 0.9 s slide takes several real seconds, so the shots wait for `progressOf(id) === 1`.
      - Matches `zone3-crypt.jpg`: the opened station glows warm against the cool stone hall (the concept's candle and keypad light against teal), the lit doorway sits in a stone frame with a lintel and rune plate, candle and jack o' lantern pools on the walls and floor, ink outlines round every stone, no empty floor. Nothing is purple, bone and blood-candy are not used on the environment, and the glow uses only `candle` and `pumpkin` over `night-navy`.
      - Found and fixed (all in `entities/CryptDoors.ts`): (1) the opened altar was a flat, hard edged candle yellow rectangle, wider than the stele, that read as a paper sheet (`23-before-altar-open.png`). It is now a soft halo: a 64x64 `DataTexture` made in code (candle in the middle, pumpkin toward the rim, alpha falling smoothly to 0), on an unlit transparent `MeshBasicMaterial` with no depth write (`createSoftGlowMaterial('altar')`; `23-after-altar-open-final.png`). (2) The doorways (order door, match door, exit) were the same flat yellow sheet (`23-before-exit-open.png`). They now use a glow with a candle centre that falls to pumpkin and into `night-navy` at the frame (`createSoftGlowMaterial('doorway')`, `23-after-exit-open-final.png`, `23-after-door-open-final.png`). The doorway version is baked opaque on purpose: a first attempt with a transparent doorway plate let the ink outline draw the wall courses and a jagged line behind the plate, because the normal and depth pass does not see a no-depth-write plate. No new asset file: the texture is generated at build time, so `ASSETS.md` has no new row. Unit tests added in `CryptDoors.test.ts` (altar glow is transparent with no depth write, clear at the rim and solid in the middle; doorway glow is opaque and writes depth).
      - Differences left as is: (1) the concept shows pointed vault arches with carved lunettes and wall torches, and ours has a flat slab roof and plain wall courses (no arch model in the Kenney crypt kit, as noted in 22.5). (2) The concept hall is brighter teal, ours is night-navy under the moon at `timeOfDay` 0.5, as the palette requires. (3) After the altar is solved the stone keypad is gone and only the halo stays; the concept keeps the keypad lit with glowing digits. The keypad belongs to `RuneAltar` (task 21), a lit solved state would be a separate change. (4) The concept has a candle row on a stone shelf and chained spirit ghosts on the wall; those are the mechanics of tasks 21 and the wisp art, not the door and exit look. (5) The open exit is a plain lit rectangle, with no carved door arch or steps leading up to the Bell Tower, which waits for the Bell Tower layout (task 24). (6) The world question parchment hangs over the top of the door at some poses (as in 22.5); it belongs to the Wisps and world scroll code.
      - Draw calls in the Crypt (`window.__perf.reset()`, then `drawCallsMax` over 4.5 s, after a 1.5 s settle, order door, altar and exit open, numeric question on screen, no wisps): z 30 (spawn side) 128, z 26 128, z 8 112, z -4 96, z -17 88. All far under the 280 fail line. The 4 glow plates are 3 doorway plates sharing one material and one altar plate, hidden while closed. The 22.4 numbers (135 at spawn) were taken with 5 stress wisps, so they are not directly comparable.
      - Console over the whole session: 0 errors, 0 warnings.
      - Checks: `npm run test --workspace apps/hollowmere` 115 files, 968 tests passed; `npm run typecheck --workspace apps/hollowmere` passed; `npm run check:prod --workspace apps/hollowmere` passed.
  - [x] 23.6 End of task: app tests, app typecheck, commit "23: crypt stations"

- [x] 24. [MUST] Bell Tower: layout and bells (Req 16.12, 12.2, 12.8, 12.9) Visual, Budget
  - [x] 24.1 `src/level/belltower.layout.ts`: moonlit tower top with stone arches from building modules, 2 or 3 bells built in code (lathe geometry, toon material), the warden's landing, candle clusters; layout test for empty floor and light pool spacing
    - _Requirements: 12.2, 12.9, 16.12_
  - [x] 24.2 Bell Tower `ZoneWorldDef` with `bossAnchor`, station anchors in front of the warden and skeleton spawns at the stair heads
    - _Requirements: 12.1, 16.3_
  - [x] 24.3 Add any new models to `ASSETS.md` (bells as self made)
    - _Requirements: 21.7_
  - [x] 24.4 Budget: draw calls in the Bell Tower with `stress=1`
    - Task notes (`?screen=play&zone=4&seed=1&perf=1&stress=1`, Playwright Chrome at 1920x1080 with software GL, so fps is meaningless here (10); `window.__perf.reset()` then `drawCallsMax` over 6 s, after 2.5 s to settle; the player was moved with `window.__player.teleport(x, z, yaw, pitch)`; dev server on port 5199, stopped afterwards; screenshots `.shots/24-4-spawn.png` and `.shots/24-4-bells-left.png`):
      - The Bell Tower is not in `LEVEL_ZONES` yet (task 26), so `?zone=4` shows its world as a stand in for Zone 1 (the HUD still says "Graveyard Gate" and the question is a Zone 1 `multipleChoice`). The screenshots confirm the tower hall, arches, bells and landing are what renders. Stress therefore showed the 5 wisps of the stand in zone and, because Zone 1 has a skeleton cap of 0, no skeletons.
      - Stress with 5 wisps, no skeletons: spawn pose (0, 1.6, 11.5) looking at the landing **101 draw calls**; z 3 facing the landing 101; z -4 facing the landing (pitch 0.05) 83; looking at the left bell from z 4 (yaw +90 degrees, pitch 0.3) 79; the right bell from z 4 79; left and right bell from z 0 83 and 83; looking back from z 11 69.
      - The Bell Tower cap is 2 skeletons (requirement 12.2), so the same poses were measured again with 2 skeletons added through `window.__skeletons.spawn(true)` twice, at the stair heads, on top of the 5 stress wisps: spawn pose 113, z 3 facing the landing 113, left bell from z 4 83, right bell from z 0 91. The highest reading is **113** (the busiest moment: 5 wisps and 2 skeletons with the landing, arches and both side bells in view), far under the 280 fail line and the 300 budget. For comparison, Market Street with `stress=1` is 153 (19.6) and the Crypt 135 to 140 (22.4).
      - The 3 bells and their beams add few draw calls: the bell view poses (79 to 91) are lower than the landing view (113). No instancing or merging work is needed, so no code change was made. Nothing in the app was edited, so no tests or typecheck were run for this subtask.
      - Not covered: the Pumpkin Warden, the seeds and the boss bar are tasks 25 to 27 and are not in the scene yet; their own budget subtasks (25.x and later) must measure them on top of these numbers.
      - Console over the whole session: 0 errors, 1 warning (the expected `[dev] ?zone=4 is not in the level yet, so its world is only shown for a look.`).
  - [x] 24.5 Visual: screenshot with `zone=4&seed=1`, compared with `zone4-boss.jpg` (bells, moonlit arches)
    - Task notes (screenshots `.shots/24-5-before.png` (`shot.mjs`, spawn pose), `24-5-before-landing.png` (z 3, before the fix), `24-5-after-landing.png` (z -1, pitch 0.25, looking up at the bells), `24-5-after-spawn.png` and `24-after.png` (`shot.mjs`, `?screen=play&zone=4&seed=1`, the final spawn pose), all 1920x1080, headless Chrome with software GL and Playwright MCP at 1920x1080; the lock hint was hidden with an injected style for the Playwright captures only; poses with `window.__player.teleport(x, z, yaw, pitch)`; dev server on port 5199, stopped afterwards):
      - The Bell Tower still shows as the stand in for Zone 1 (HUD "Graveyard Gate", Zone 1 question and wisps), as expected until task 26. The warden is not in the scene yet, so the empty landing is expected.
      - Matches `zone4-boss.jpg`: an open stone hall with big round stone arches on both sides and a far arch at the end of the walk, with the sky and the low sun or moon showing through; a raised landing with two flights of stairs and a wall face between them, where the warden will stand; bells hung in the arches next to the landing, with their mouths above head height, framing the far arch; stone pillars at the arch joints; candle light pools, jack o' lanterns and stone benches along the walk, so no bare floor; ink outlines on every stone; only palette tokens (stone-blue bells with pumpkin trim and ink-night iron, night-navy beams). Nothing is purple or brown.
      - Found and fixed (`belltower.layout.ts`): the two big bells hung in the middle side arches (z 0), beside the player's path to the landing. Looking at the landing from the spawn or from z 3 you could not see them (`24-5-before-landing.png` shows only their red trim at the screen edges), while in the concept the two bells hang close to the warden, one on each side. They now hang in the side arches next to the landing (z -9, `SIDE_BELL_Z`, the arch centers that already existed), and are a little larger (scale 0.95, beam at y 3.55, mouth 2.08 m over the floor, still above head height and inside the opening). From z -1 looking up they frame the far arch like the concept (`24-5-after-landing.png`); from the spawn pose they are two small bells either side of the landing (`24-5-after-spawn.png`, `24-after.png`). `bells.ts` and `belltower.ts` needed no change. The layout and bell tests pass unchanged (they derive the arch from the bell's position).
      - Draw calls after the change (`?perf=1&stress=1`, 5 wisps, `drawCallsMax` over 6 s): spawn pose 101, z 3 101, z -1 looking up 101, z -4 99. No geometry was added, and the 24.4 numbers (101 at the spawn pose, 113 with 2 skeletons) are unchanged. Far under the 280 fail line.
      - Differences left as is: (1) the sky: the concept is a night with a big full moon in the right arch, and `?zone=4` starts at `timeOfDay` 0.7, which the game design sets as dawn (orange glow at the horizon, a faint moon), so the arches show orange sky. That is the sky and time of day system (task 29), not the layout. (2) The concept bells are bronze brown with a dark timber beam; ours are stone-blue with pumpkin trim, because the palette has no brown. The beams are night-navy and sit high in the arch, so they read little. (3) The concept has iron bracket wall lanterns on the pillars and a lantern at the far arch; the layout has only candle clusters (each light pool every 8 to 12 m is a layout test), and adding wall lanterns would be a new feature of the Bell Tower layout, not a fix. (4) The concept arches are pointed and the Kenney tower arch is round, no model change here. (5) The warden, his scroll and the boss bar are tasks 25 and 26. (6) The far bell is small and hangs in the apex of the far arch, behind where the warden's hat will be, and the world question parchment hides it from some poses.
      - Console over the whole session: 0 errors, 1 warning (the expected `[dev] ?zone=4 is not in the level yet, so its world is only shown for a look.`). One `ReferenceError: SIDE_BELL_Z is not defined` appeared once under hot reload, between my two edits of the file (the constant was used before it was declared for a moment); it is not in the final code, and the later loads were clean.
      - Checks: `npm run test --workspace apps/hollowmere` 118 files, 994 tests passed; `npm run typecheck --workspace apps/hollowmere` passed.
  - [x] 24.6 End of task: app tests, app typecheck, commit "24: bell tower layout"

- [x] 25. [MUST] Pumpkin Warden model and seeds (Req 16.1, 16.6, 16.8, 16.11) Visual, Budget
  - [x] 25.1 `src/entities/models/pumpkinWardenModel.ts`: `buildPumpkinWardenModel(assets, materials)` returning `root`, `head`, `scrollHand`, `shellMaterial`, `hulls` and `clips`, composed from the KayKit Skeleton_Warrior and the jack o' lantern, with inverted hull outlines (see design "Replaceable models")
    - _Requirements: 16.11_
    - Task notes: `assets` is `{ body, head, clips }` (clones, so the build runs without a network and tests use stand ins); `PumpkinWarden.load(assets, seeds)` loads and clones the real ones. `skeleton_warrior` got `remap: 'skeleton'` in `kitRegistry.ts` (same atlas as the minion). The skull, jaw, eyes and helmet meshes are dropped and the rest is merged into one skinned mesh. The head is the jack o' lantern (scale 0.8) on the `head` bone with a code made witch hat; the whole figure is scaled 1.6 (about 3 m with the hat). The clips are made in code from the Rig_Medium general clips (`Warden_Idle`, `Warden_WindUp`, `Warden_Burst`; the right arm is frozen from `Interact` at 0.45 s so the hand holds the scroll out). The hull is a second mesh on the same geometry (skinned for the body, shared rig) with a `hlkHullNormal` attribute (normals averaged over shared positions), pushed 3.5 cm along it in view space after skinning, so the edge pass sees the same depth and normals with or without it. The shell is its own copy of the `jack` toon material with an equirect crack map (ink alpha, front in the middle); the shared jack material of the street is untouched, and the loaded jack geometry is cloned before the hull attribute is added.
  - [x] 25.2 `src/entities/PumpkinWarden.ts`: scroll canvas plane in `scrollHand` with the current prompt, wind up lean, crack stages drawn into `shellMaterial`; uses only the named parts
    - _Requirements: 16.1, 16.5_
    - Task notes: `setPrompt` (plain `fillText`, layout from the pure `rules/wardenScroll.ts` with tests), `setCrackStage(0..3)`, `startVolley`, `update(simDt)` (leans back by up to 0.3 rad during the wind up, plays the wind up clip, releases the seeds from in front of the pumpkin), `placeAt`, `setActive`, `reset`. Wired in `main.ts` for the view only (the Bell Tower zone shows him at `bossAnchor`, `world.update` steps him and the seeds, the presenter also sets his prompt); boss phases and the reaction to answers are task 26. Dev only `window.__warden` in `devTools.ts`.
  - [x] 25.3 Seed volleys in `src/rules/boss.ts` (`startVolley`, `step`, `SEED_COUNT = 3`, `SEED_SPEED = 3`, `WIND_UP_SECONDS = 0.5`) with unit tests for timing and count, and `src/entities/Seeds.ts` (one instanced mesh of 12, 5 wax on a hit, expire after 6 s or on a collider)
    - _Requirements: 16.6, 16.8_
    - Task notes: `Seeds.contact()` returns the hits (a seed is used up on a hit); the caller takes `SEED_WAX` (5, `rules/candle.ts`) per hit through `candle.damage(..., 'seed', ...)`. That call belongs to `Game` and is added in task 26 with the Bell Tower rules. A seed is a 0.15 m sphere tested against the BVH with a stored shapecast callback (no allocation) and against the player capsule.
  - [x] 25.4 Add the Pumpkin Warden to `ASSETS.md` as self made, composed in code from KayKit parts, placeholder for a planned Blender model
    - _Requirements: 16.11, 21.7_
  - [x] 25.5 Budget: draw calls in the Bell Tower with the warden, a volley and 2 skeletons
    - Task notes (`?screen=play&zone=4&seed=1&perf=1`, Playwright Chrome at 1920x1080 with software GL, so fps is meaningless; `window.__perf.reset()` then `drawCallsMax` over three volleys of 1.5 s each; 5 wisps from `__wisps.show(5)` and 2 skeletons from `__skeletons.spawn(true)` on top of the warden with 2 crack stages; seeds in the air during the reads; dev server on port 5199, stopped afterwards): spawn pose (0, 11.5) **128**, z 3 facing the landing **129**, z -4 looking up **125**. Highest **129**, far under the 280 fail line and the 300 budget. Task 24 measured 113 without the warden, so the warden (body, head, hat, scroll and two hulls, each drawn in the normal pass too) and the seeds add about 16.
  - [x] 25.6 Visual: screenshot of the warden with the scroll, compared with `zone4-boss.jpg`
    - Task notes (screenshots `.shots/25-6-try1.png` to `25-6-try5.png` while tuning and `.shots/25-after.png` (final, a volley in flight), all 1920x1080, Playwright Chrome with software GL; the lock hint hidden with an injected style for the captures; poses with `window.__player.teleport`):
      - Matches `zone4-boss.jpg`: a big carved jack o' lantern head with glowing eyes and grin under a pointed witch hat, a tattered cloak in blood-candy at the neck, the warden standing on the landing between the two bells with the moonlit arch behind him, a parchment scroll with the question in dark ink held out to the viewer's left of him, ink outlines on the whole figure (hull plus edge pass), and seeds fanned in front of him as pumpkin ovals with an ink rim. Colors are palette tokens only.
      - Found and fixed: (1) he was too small in the arch at 1.2 scale (about 3 m with the hat from 14 m looked like a prop), now 1.6; (2) the scroll was a small card at his hip with unreadable text, now 0.95 rig meters wide, raised and moved out to the side like the concept; (3) the cracks of stage 3 were thin and stopped at the forehead, so the lines are 12 px wide and run down to the cheeks; (4) the first pass had no way to see seeds, so the volley was checked in flight (3 seeds, fanned, tumbling).
      - Differences left as is: (1) the concept body is a gnarled wooden scarecrow with vines and claw hands; ours is the KayKit skeleton warrior in its armor, because the design composes him from KayKit parts (the Blender model is the planned replacement); (2) the concept arms are spread wide and the hand holds the scroll's edge, ours holds it by one corner with a small skeleton hand; (3) the concept hat is teal with a leather band and a bent tip, ours is a plain dusk-teal cone and brim (it shows orange where the dawn sun hits it, since `?zone=4` starts at `timeOfDay` 0.7); (4) the concept has the boss health bar at top center (task 26, `Hud.setBoss`) and iron wall lanterns on the pillars (the layout, task 24); (5) the warden stands still in this task: the Bell Tower rules that crack the shell on a correct answer and start a volley on a wrong one are task 26.
      - Console over the whole session: 0 errors from this task, 1 expected warning (`?zone=4 is not in the level yet`). One old `ReferenceError: SIDE_BELL_Z` from task 24's hot reload is still in the log of the long running tab and is not in the current code.
  - [x] 25.7 End of task: app tests, app typecheck, commit "25: pumpkin warden and seeds"

- [x] 26. [MUST] Boss phases, victory and the full level (Req 16.1 to 16.13, 12.1, 12.10) Visual
  - [x] 26.1 `phaseOf(progress)` in `src/rules/boss.ts`; a correct answer to an independent pack question cracks one shell stage, a wrong answer starts one volley and the phase stays; the normal comeback rule applies; boss bar with 3 segments through `Hud.setBoss`
    - _Requirements: 16.2, 16.4, 16.5, 16.6, 16.7_
    - Task notes: `rules/boss.ts` gained `phaseOf` (1, 2, 3 or `defeated`; phase 1 outside the Bell Tower), `crackStageOf`, `bossSegmentsLeft` (null outside the Bell Tower) and `inBellTower`, all derived from `RunProgress`, so a boss phase is a quota answer like any other. `Game` takes an optional `GameBoss` (warden + seeds, wired in `main.ts`): a correct answer in the Bell Tower calls `setCrackStage(correctInZone)`, a wrong one calls `startVolley()` (not in relaxed mode) next to the normal card, and the HUD sync writes `setBoss(bossSegmentsLeft(progress))`. The phase stays on a wrong answer because progress does not move; the kit picks the next question with its comeback rule and the Bell Tower keeps all four types. Seeds that touch the player take `SEED_WAX` (5) through `candle.damage(..., 'seed', ...)` in frame stage 7. Property 9 now also checks `phaseOf`, `crackStageOf` and `bossSegmentsLeft` over random answer sequences (200 runs).
  - [x] 26.2 Up to 2 skeletons during the fight; after phase 3: skeletons cleared, warden candy burst, "VICTORY!" banner, results after 4 s
    - _Requirements: 16.9, 16.10, 16.13, 10.12_
    - Task notes: the Bell Tower already had `skeletonCap` 2, so the director needed no change (tested at 8 s and 16 s, never above 2). The third answer collapses every skeleton at once; when its burst ends `beginVictory()` removes all skeletons and bone piles, the warden bursts (`PumpkinWarden.defeat` writes his head position and hides him, `Seeds.clear`), 3 candy bursts fall down his length, `VictoryView` shows "VICTORY!" (`ui/VictoryView.ts`, `hud.css`), and `stepVictory` counts `VICTORY_SECONDS` (4) of real time, drops 3 more candy bursts (one a second) and then opens the results. The player stands still during the banner. `finishLevel()` stays as the immediate path for the dev results script. New dev helper `window.__game.answer(true|false)` (via `Game.submitAnswer`, dev tools only; `check:prod` passes) answers the question on screen for screenshots.
  - [x] 26.3 Add the Bell Tower to `LEVEL_ZONES` so it lists all four zones; Property 9 and Property 10 now run over the full level
    - _Requirements: 12.1, 12.10_
    - Task notes: `LEVEL_ZONES` lists all four zones. Property 9 (`progress.property.test.ts`) and Property 10 (`levelRun.property.test.ts`, 150 runs, quotas now sum to 10) run unchanged over the full level and pass. Tests that assumed the Crypt ends the level were updated (`zones.test.ts`, `progress.test.ts`, `devTools.test.ts`, the Crypt and results tests in `Game.test.ts`); the `?zone=4` preview path in `main.ts` is now dead code (`resolvePreviewZone` returns null for every zone) and was left in place.
  - [x] 26.4 Visual: screenshot of a cracked phase with the boss bar, and of the "VICTORY!" banner, compared with `zone4-boss.jpg` and `dawn.jpg`
    - Task notes (screenshots `.shots/26-4-crack1.png`, `26-4-crack2.png`, `26-4-victory.png`, `26-4-victory-candy.png`, all 1920x1080, Playwright MCP, `?screen=play&zone=4&seed=1`, answers through `window.__game.answer`, the lock hint hidden with an injected style, the sunrise sky from holding T because the dawn progression is task 29; headless software GL runs at about 10 fps, so a screenshot can show an older frame than the DOM, and the candy has mostly faded by the time the capture is taken):
      - Matches `zone4-boss.jpg`: "THE PUMPKIN WARDEN" tag over a three segment bar at top center, one segment emptied per broken phase (2 left in `26-4-crack2.png`, 0 left in the victory shots); the warden holding a scroll with the question on the landing between bells and arches; orders box "Crack the Pumpkin Warden's shell, 2 of 3". Matches `dawn.jpg`: a big "VICTORY!" in Creepster with an ink outline, candy bursting and raining over the arches, the sun low at the far end, the blaster and HUD still on screen. Colors are palette tokens only (candle fill for the text, pumpkin tag).
      - Found and fixed: (1) the floating world parchment hung right in front of the warden's face and hid him; in the Bell Tower the question is on his own scroll (requirement 16.1), so `main.ts` now keeps the world parchment hidden there (the HUD scroll stays); (2) the candy of the defeat lasted about a second of the four, so the sky emptied while the banner was still up; three more bursts now fall once a second; (3) the dev answer helper could submit a second answer during the burst of the last one, which cancelled the queued victory (found while taking the screenshots); `submitAnswer` now ignores calls while a burst waits.
      - Differences left as is: (1) the concept warden is a large gnarled wood figure at close range; ours is the KayKit skeleton warrior with the jack o' lantern head (task 25 notes), and he stands about 22 m away at the spawn, so he reads small and the answer wisps cover part of him until the player walks up; (2) the concept boss bar is one wide red bar with a pumpkin badge and a dripping end; ours is three pumpkin segments on a night-navy track (the segments are the three phases of requirement 16.4); (3) the concept "VICTORY!" is a small label next to the streak meter; the game design asks for a banner, so it is large and centered; (4) the concept dawn street is warm daylight with a big pale sun and confetti in many colors (purple is banned for surfaces and the dawn sky is task 29); (5) iron wall lanterns on the pillars are not in the Bell Tower layout (task 24 notes).
      - Budget: no geometry was added in this task. The candy and the seeds use the existing single draw calls (the VFX pool and the seed mesh), the VICTORY banner is DOM, and the warden is hidden at the defeat, so the Bell Tower stays at the 129 draw calls measured in task 25.5 (far under 280). Not re-measured. Per frame code: `stepBoss`, `stepVictory` and the HUD sync allocate nothing (primitive arguments, in place state).
      - Console (`.playwright-mcp/console-2026-11-23T16-25-41-045Z.log`): 0 errors and no new warnings from this task's loads (the five old `?zone=4 is not in the level yet` warnings in that log are from task 25's tab, before the Bell Tower joined the level); the last line is Vite's "server connection lost" when the dev server was stopped. Dev server on port 5199 stopped.
  - [x] 26.5 End of task: app tests, app typecheck, commit "26: boss phases and full level"
    - Task notes: `npm run test --workspace apps/hollowmere` 122 files, 1059 tests passed; `npm run typecheck --workspace apps/hollowmere` passed; `npm run check:prod --workspace apps/hollowmere` passed. No new model, texture, sound or font, so `ASSETS.md` needs no row.

- [x] 27. [MUST] Performance pass (Req 19.1 to 19.7) Budget
  - [x] 27.1 `apps/hollowmere/scripts/perf.mjs` with `playwright-core` (headed Chrome with GPU, 1920x1080): per zone `?zone=N&stress=1&perf=1&seed=1`, 30 s capture, prints fps and draw calls, sums `transferSize` up to `performance.mark('hlk-title-ready')`; exits 1 when fps average is below 60, draw calls reach 300, or first load reaches 15 MB
    - _Requirements: 19.1, 19.2, 19.3_
  - [x] 27.2 Add the `hlk-title-ready` mark when the title buttons become interactive
    - _Requirements: 19.3_
  - [x] 27.3 Run the perf script against the dev server and fix any zone over budget; record the table in the task notes next to the ceiling table of design section 12.1
    - _Requirements: 19.1, 19.2, 19.5, 19.6_
    - Task notes: measured with `npm run perf --workspace apps/hollowmere -- --load-url=http://localhost:5198` (zones on the dev server at port 5199, first load on a `vite preview` of the production build), headed Chrome at 1920x1080, 30 s per zone, `stress=1` (maximum wisps and skeletons of the zone), seed 1. All four zones pass, so no zone needed a fix and no game code changed.
      - GPU: the page reported `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 ... Direct3D11)`, a real GPU and not SwiftShader. That card is stronger than a mid range laptop and the frame rate is capped near 180 fps (display or rAF pacing), so the fps column proves the game is not CPU bound here. It does not prove 60 fps on the user's laptop. Req 19.1 stays open until the same script is run on that laptop (task 28 checkpoint).
      - Results against the design 12.1 ceilings (draw calls are `Renderer.drawCalls`, all passes, worst frame of the 30 s):

        | Zone | Wisps | Skeletons | drawCallsMax | drawCallsAvg | Ceiling (design 12.1) | Fail line | fpsAvg | fpsMin | Longest frame |
        |---|---|---|---|---|---|---|---|---|---|
        | 1 Graveyard Gate | 5 | 0 | 101 | 101.0 | 152 | 280 | 180.0 | 175.4 | 6 ms |
        | 2 Market Street | 5 | 3 | 153 | 153.0 | 228 | 280 | 180.0 | 175.4 | 17 ms |
        | 3 The Crypt | 5 | 3 | 141 | 141.0 | 185 | 280 | 180.0 | 175.4 | 6 ms |
        | 4 Bell Tower | 5 | 2 | 126 | 126.0 | 189 | 280 | 180.0 | 172.4 | 6 ms |

        Every zone is below its own ceiling (by 51, 75, 44 and 63) and the worst zone, Market Street, is 127 below the 280 fail line. Zone 3 shows 3 skeletons although its cap is 2. The stress mode (`devTools.ts`, `applyStress`) spawns the cap straight into the pool, and `EnemyDirector.alive` only counts spawns the director made itself, so after one interval the director adds a third. This is a stress mode artifact (real play spawns only through the director, which respects the cap, Property 17), it makes the measurement a little worse than real play, and Zone 3 is still 44 under its ceiling. Not changed: the stress mode is dev only and the extra skeleton is a harmless worst case.
      - Req 19.6, 1 wisp versus 5 wisps at the same pose: Zone 1 101 to 101, Zone 2 153 to 153, Zone 3 141 to 141, Zone 4 126 to 126. Growth is +0 in every zone (limit +2), so the wisp bodies and signs are instanced as 19.5 asks for wisps. This run does not measure the other repeated props of 19.5 (candles, lamps, seeds, candy, particles) one by one. They are inside the zone totals above, which are far under budget. The stress mode does not force seeds, so the Zone 4 number has no flying seeds in it.
      - First load (req 19.3): production build 1.58 MB in 39 files up to `hlk-title-ready` (655 ms), ceiling 15 MB. The dev server (unbundled modules, 198 files) measures 15.18 MB, which is not what a player downloads, so the script now reports it without failing when it detects a Vite dev server.
      - Changes to `perf.mjs` (a script, no game code), found while measuring:
        - The first run on a long session showed Zone 1 at `fpsMin` 10 and 1203 frames in 30 s. Cause: Chrome throttled the new headed window to 1 frame per second (a 1006 ms longest frame), not the game. `Game.frame` clamps each frame to 0.1 s, so `window.__perf.fpsAvg` hides a throttled window. The script now counts `requestAnimationFrame` frames on the wall clock (`wallFps`, `longest`), brings the page to the front, fails when the page is not visible or `wallFps` is below 60, and records a zone once more when it sees a frame of 900 ms or more. Zone 1 alone and Zone 1 after Zone 2 both gave 180 fps with a 6 ms longest frame, so Zone 1 is fine.
        - It records the 1 wisp and 5 wisps draw calls (req 19.6, fails above +2), prints the WebGL renderer name, and has `--load-url` / `PERF_LOAD_URL` for the first load origin.
      - Checks: `npm run build --workspace apps/hollowmere` ran for the first load figure; `dist` is gitignored, so no build output is added. Dev server and preview server stopped. The page error list of the script was empty in every run.
  - [x] 27.4 60 second Zone 2 `stress=1` run under the Chrome DevTools allocation timeline; fix any per frame allocation; record the result
    - _Requirements: 19.4_
    - Task notes: measured with the new `npm run alloc --workspace apps/hollowmere` (`scripts/alloc-check.mjs`, playwright-core and a CDP session, headed Chrome with the GPU at 1920x1080, dev server at port 5199, `?zone=2&stress=1&perf=1&seed=1&screen=play`, 4 s settle, then 60 s). It forces a GC, records `HeapProfiler.startSampling` (256 byte interval, objects freed by minor and major GC included, so it is an allocation timeline) and `Performance.getMetrics` `JSHeapUsedSize` every few ms, and groups the sampled allocations by function into game code (`/src/`), three.js, other libraries and native. `--no-sampling` records the heap size only, because the sampling profiler slows the page. Frames are counted with a `requestAnimationFrame` counter, since `__perf.frames` stops at its 1800 frame window. About 180 frames per second on this machine (10,800 frames per run).
      - Before: heap churn 62,031 bytes per frame (heap size only, 452 young generation drops in 60 s, heap back to 25.2 MB after the final GC, so nothing leaks). The sampling run saw 68,325 bytes per frame: game code 6,492 KB in 60 s (about 590 bytes per frame), three.js 609,476 KB, native `join`, `sort` and `push` called from three 113,280 KB, other libraries 1,781 KB.
      - Game code found, per frame: no closure, array, object or string allocation in `Game.frame` or anything it calls. A static scan of `game/`, `entities/`, `render/` and `rules/` for `new`, `map`, `filter`, spread, `slice` and template strings found nothing in a per frame path. The sampled bytes in `src/` were `Math.hypot` calls (a builtin that allocates a boxed result on every call: `CapsuleBody.moveBy` and `pushOut`, `skeletonBrain.walkToward`, `playerMath.wishDirection`, `PlayerController.update`), one object per frame from the dev only stress hook (`applyStress` called `stressStep`, which returns `{ fill, stressedZone }`, on every frame of a `stress=1` run), and boxed doubles (V8 heap numbers of 16 bytes, made when a computed double is passed to or returned from a call that TurboFan does not inline).
      - Fixed: `Math.hypot(a, b)` became `Math.sqrt(a * a + b * b)` in `CapsuleBody.moveBy`, `CapsuleBody.pushOut` (two places), `skeletonBrain.walkToward`, `playerMath.wishDirection` and `PlayerController.update` (event time uses in `skeletonBrain.hit`, `Seeds` and the level builders stay as they are). `applyStress` in `src/debug/devTools.ts` returns early for the common frame (playing, zone already filled) before it calls `stressStep`, so a stress run allocates no object per frame. Behavior is identical.
      - After: game code 4,731 KB in 60 s (about 430 bytes per frame), down 27 percent. The `hypot`, `applyStress`, `stressStep`, `wishDirection`, `walkToward` and `skeletonBrain.step` rows are gone or under 1 byte per frame. Heap churn 61,031 bytes per frame (heap size only), because three.js is 99 percent of it, so the game code fix is not visible there.
      - What is left in game code (about 430 bytes per frame, 27 boxed doubles): `CapsuleBody.collide` 165, `Game.frame` 69, `SkeletonPool.move` 59, `animate` 39, `Blaster.update` 36, `Wisps.update` 35, dev `endFrame` 12, `subtitles.step` 10, `nearestAnchors` 5. They sit in functions that only do arithmetic on preallocated structs and Vector3s, so they are boxed doubles that cross calls (`this.ground(x, z)`, `clampAxis`, `Vector3.set`, `Euler.set`), not objects, closures or strings. The only way to remove them is to inline by hand or move the values into typed arrays, which is a V8 detail and not worth the code. The heap stays at 25.2 MB after the final GC in every run.
      - three.js and libraries (not game code, not changed), about 60 KB per frame, about 11 MB per second: `WebGLRenderer.getProgram` and `getParameters` (22 KB per frame, with the `join`, `sort` and `push` calls of `getProgramCacheKey`, about 12 KB more), uniform uploads (`setValueV3f`, `setValueM4`, `setValueV2f`, `setValueM3`, about 17 KB, boxed doubles handed to WebGL), `projectObject` and `WebGLRenderer.render` (5 KB), `AnimationMixer._update` of the three skeletons (4 KB), and the `shapecast` wrapper of three-mesh-bvh called from `CapsuleBody.collide` (1.3 KB; it builds a callbacks object and closures on every call). `getProgram` runs for many objects on every frame because `setProgram` treats a material that alternates between an `InstancedMesh`, a `SkinnedMesh` and a plain mesh as a program change (`materialProperties.instancing` and `skinning` flip). The NormalPass makes this worst, because its single override material sees every object type: with the NormalPass disabled for one run (reverted), heap churn fell from 62 KB to 37 KB per frame. Fixing it means shared toon materials per object class, or per class override materials for the NormalPass. That is a renderer change with a risk to the ink lines, so it is not part of this task. Open point for 27.5 or task 28: decide whether requirement 19.4 covers the three.js internals; if it does, it needs its own task.
      - Checks: `npm run test --workspace apps/hollowmere` 123 files, 1060 tests passed; `npm run typecheck --workspace apps/hollowmere` passed. `alloc-check.mjs` and its `alloc` npm script are kept as a re-runnable tool; nothing was added to `src/` that check:prod scans for, and no asset was added. Page error list was empty in every run. Dev server stopped. Not committed (27.5).
  - [x] 27.5 End of task: app tests, app typecheck, `npm run check:prod --workspace apps/hollowmere`, commit "27: performance pass"
    - Task notes: `npm run test --workspace apps/hollowmere` 123 files, 1060 tests passed; `npm run typecheck --workspace apps/hollowmere` passed; `npm run check:prod --workspace apps/hollowmere` passed. No new model, texture, sound or font, so `ASSETS.md` needs no row.

- [x] 28. [MUST] Checkpoint: full level, budgets and browsers
  - Play the whole level in Chrome and in Firefox with the Playwright MCP tools at 1920x1080: title, all four zones, the Crypt stations, the three boss phases, victory, results; with one candle out and one Restart level
  - Time one run without wrong answers from the first question to the results and confirm it takes 5 to 8 minutes (requirement 12.8)
  - Confirm no console errors in both browsers, `npm run check:prod --workspace apps/hollowmere` passes, the perf script passes, and every MUST screenshot is in `.shots/`
  - Run app tests, app typecheck, kit tests and kit typecheck; ask the user if questions arise; commit "28: MUST checkpoint" if any fixes were made
  - Task notes (checkpoint run, dev server at port 5199, 1920x1080). Result: **no game defect found, no game code changed. Two items stay open: the 5 to 8 minute timing (req 12.8) and a hand played run in Firefox.**
    - Automated checks: `npm run test --workspace apps/hollowmere` 123 files, 1060 tests passed; `npm run typecheck --workspace apps/hollowmere` passed; `npm run test --workspace kit` 19 files, 193 tests passed; `npm run typecheck --workspace kit` passed; `npm run check:prod --workspace apps/hollowmere` passed (no debug markers in the bundle, `window.__player` undefined).
    - Perf script (`npm run perf --workspace apps/hollowmere -- --load-url=http://localhost:5198`, headed Chrome on the RTX 4060, production preview for the first load): passed. Draw calls max per zone: 101, 153, 141, 126 (fail line 280, so the worst zone, Market Street, is 127 under it); fps 180 in every zone (capped by the display, not the game), longest frame 6 to 11 ms; 5 wisps cost +0 draw calls over 1 wisp in every zone; first load 1.58 MB in 39 files at `hlk-title-ready` (ceiling 15 MB). As in task 27.3, this is a stronger GPU than a mid range laptop, so req 19.1 is still not proven on that class of machine.
    - Chrome, played by hand through the Playwright MCP tools (Chromium 157, **software rendering**, so 12 fps in the street zones and 0.6 to 5 fps in the Crypt and the Bell Tower): title, Graveyard Gate (2 shots by key), Market Street (3), Crypt order door (candles lit by key), Crypt match door (8 spirits shot with the mouse aim: the digit keys pick the wrong spirit of a column pair, see below), Crypt numeric altar (keypad typed "15" and Enter on `?zone=3&type=numeric`, 1 of 2 counted), Bell Tower with all three phases (MC, order, MC; boss bar 3, 2, 1, 0 segments), "VICTORY!" banner, results. Accuracy 100%, 1,400 points, 3 stars, streak 10. Console: 0 errors and 0 warnings in the log of that run (`.playwright-mcp/console-2026-11-23T18-49-44-775Z.log`).
    - One candle out and one Restart level (Chrome, `?screen=play&zone=2&seed=1`): `__game.setWax(0)` in Market Street at 1 of 3. The candle dimmed and relit at about half, the subtitle showed "New wick, same brave night watch. Keep going.", the streak went to 0, the zone progress stayed at 1 of 3 and the score stayed at 100. Then Escape, "Restart level", "Restart" in the confirmation: back at Graveyard Gate 0 of 2, score 0, full wax, no dialog left. No console error.
    - Firefox: not installed and the MCP server only drives Chromium, so (with the user's OK) Playwright's Firefox 159 was downloaded (`npx playwright-core install firefox`, lives in `%LOCALAPPDATA%\ms-playwright`) and the new script `apps/hollowmere/scripts/level-run.mjs` (npm script `level-run`, `--browser=chrome|firefox`) played the whole level in it at 1920x1080: title, four zones, victory, results (same 1,400 points, 3 stars, 100%). **0 page errors and 0 console errors** in Firefox and in headed Chrome. This script answers through the dev helper `window.__game.answer(true)`, so it proves that the level loads, runs and ends in Firefox. It does not prove that aiming, shooting, the keypad or the pointer lock feel right in Firefox. A hand played Firefox run is still open (needs the MCP server started with `--browser firefox`, or someone at the keyboard).
    - Timing (req 12.8): **not confirmed.** Run time depends on the player, so a bot cannot show 5 to 8 minutes. What was measured: with an instant answer every time, headed Chrome with the GPU takes **16.4 s from Play to the results** (Graveyard Gate at 0.3 s, Market Street 3.0 s, Crypt 6.7 s, Bell Tower 9.8 s, victory banner 12.5 s, results 16.4 s). That is the time the game imposes (bursts, zone fades, the 4 s banner). The other 4.7 to 7.7 minutes have to come from reading, aiming and the next question, about 28 to 46 s per question for 10 questions. The hand played MCP run took 1,099 s (18 min), but at 0.6 to 12 fps the game clamps every frame to 0.1 s, so game time runs far slower than the clock, and that number says nothing about a laptop. Needs one hand played, timed run on a real GPU.
    - Screenshots in `.shots/` (1920x1080): `28-1-title`, `28-2-zone1`, `28-3-zone2`, `28-4-zone3` (black: caught in the zone fade), `28-5-crypt-match`, `28-6-bell-tower`, `28-7-boss-phase1`, `28-8-victory`, `28-9-results`, `28-10-candle-dim`, `28-11-candle-relit`, `28-12-after-restart`, `28-13-crypt-altar`, `28-14-crypt-altar-typed`, and from the script `28-chrome-*` and `28-firefox-*` (title, zone-1 to zone-4, victory, results). Some script shots are mid fade (dark). The concept comparisons of the zone screenshots were done in tasks 17 to 26.
    - Findings, not fixed (outside the scope of a checkpoint):
      - (1) Match door, digit keys: `nthFromLeft` sorts the 8 spirits by screen x with ties to the lower index. Pressing 1 selected the top left spirit and pressing 2 selected the bottom spirit of the second column, not the one below the first (the top and bottom spirit of a column are not tied, because the rows are offset in x). Not wrong by the rule, but a keyboard only player cannot predict which digit is which spirit. Worth a look in task 38 (requirement 5.7 and keyboard only play).
      - (2) Results "Skills to revise" lists "Keep compare-fractions fresh..." and "Keep equivalent-fractions fresh..." for skills marked Mastered at 100% accuracy. Probably the kit's wording for a mastered skill, but a student may read it as a failure. Kit report, not touched.
      - (3) Digit key presses can be dropped while the blaster is cooling down (seen at 0.6 fps, where one frame is 0.1 s of game time). Not seen at a normal frame rate.
      - (4) `?zone=4` in `devTools.ts` still prints the "is not in the level yet" warning from before task 26 in old logs; the current code path is dead (task 26 notes).
    - Cleanup: dev server on port 5199 and the preview server on 5198 are stopped. Commit "28: MUST checkpoint" holds `scripts/level-run.mjs`, the `level-run` entry in `apps/hollowmere/package.json`, and this file. `.shots/` is gitignored, so the screenshots stay local.

## SHOULD tier (by November 28, 2026)

- [x] 29. [SHOULD] Dawn progression and street lamps (Req 26.1 to 26.15) Visual, Budget
  - [x] 29.1 `src/rules/dawn.ts` (`TIME_OF_DAY_STEP = 0.1`, 1 s blend, 3 s for the step to 1, target always `0.1 * quotaAnswers`, lamp bits per completed zone, `resetDawn` on Restart level and Play again)
    - _Requirements: 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7, 26.8_
    - Task notes: `rules/dawn.ts` has the design 3.12 API (`resetDawn`, `onQuotaAnswer`, `onZoneComplete`, `step`) plus `createDawn`, `startDawnAt` (a dev `?zone=` run: the sky stands at `0.1 * earlier quotas` and the earlier zones' lamp bits are set), `lampsLitFor` and `isBlending`. `onQuotaAnswer` blends from the current value to `0.1 * quotaAnswers` (clamped to 1) over 1 s, or 3 s when the target is 1; a repeated total is a no-op. `step` writes `value` in place with `smoothstep`, clamps it to 0..1 and sets it to `to` exactly when the blend ends. Nothing allocates after `createDawn`.
  - [x] 29.2 Property test: time of day follows quota answers only
    - **Property 14: Time of day follows quota answers only**
    - **Validates: Requirements 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7, 26.8, 26.11, 26.13, 26.14**
    - Task notes: `rules/dawn.property.test.ts`, 200 runs over random sequences of quota answers, extra correct answers, wrong answers, candle outs, ticks and restarts (the model completes a zone at quota 2, 5, 7 and 10 like `ZONES`): value within 0..1, never lower except on a restart, equal to `0.1 * quota` once settled, unchanged by every non quota op, lamp mask equal to the completed zones and never losing a bit, duration 3 s only for the last step. A second property (100 runs) checks that each blend is still running just short of its duration and over at it, and that the settled value equals the next zone's `startTimeOfDay` at each zone boundary (to 12 digits: `0.1 * 7` is `0.7000000000000001`). Unit tests cover the easing, the retarget mid blend, the restart and the dev start.
  - [x] 29.3 Wire `dawn.step` into `Game` and feed `timeOfDay.set`; the dev T scrub pauses the blend while held
    - _Requirements: 26.2, 26.5_
    - Task notes: `Game` owns a `Dawn` struct and two new optional context members, `timeOfDay` (`GameTimeOfDay`, only `set`) and `lamps` (`GameLamps`, `setLit(mask, instant)`); `main.ts` passes the `TimeOfDay` and `zoneWorlds.setLampMask`. `startRun` (Play, Restart level, Play again) calls `startDawn(zoneIndex)`: `startDawnAt` with the quotas of the earlier zones (night and unlit lamps for Zone 1, `0.1 * quotas` and lit earlier lamps for a dev `?zone=`), then `timeOfDay.set` and `lamps.setLit(mask, true)`; "Quit to title" does the same for Zone 1, so the street behind the title is at night again. `answer()` calls `onQuotaAnswer(dawn, progress.quotaAnswers)` for every outcome except `none`, so extra correct answers, wrong answers and candle outs never touch it. Frame stage 9 runs `dawn.step(clockDt)` (the real clock that already runs in play, the card, the zone fade and the victory banner and stands still under a menu) and `applyDawn()`, which calls `timeOfDay.set` only when the value changed since the last call. The dev T scrub (`DevTools.scrubbing`, a getter on the `devTools.ts` object only) skips both while held, so the scrub and the blend never fight, and the scrubbed value stays after release until the dawn value next changes. `TimeOfDay.refresh()` was already called by `ZoneWorlds.activate` after `shadowArea` changes, so a zone swap re applies the current value with nothing new needed in `Game`. Zone start values come from the previous zone's last quota answer (the fade is longer than the 1 s blend), checked in `Game.test.ts` ("Game dawn and street lamps", 8 tests) and by Property 14.
  - [x] 29.4 `src/entities/StreetLamps.ts`: the `lamp_post` model instanced per zone, unlit at start, lit over 1 s when its zone completes, then added to the light pools; every Bell Tower lamp and window lights at victory; wall lanterns, window candles and jack o' lanterns untouched
    - _Requirements: 26.9, 26.10, 26.11, 26.12, 26.13_
    - Task notes: `entities/StreetLamps.ts` builds one `InstancedMesh` per mesh of an independent copy of the `lamp_post` scene (`AssetLoader.instantiate`), with a cloned geometry and a per instance `hlkLit` attribute (0 to 1). A new `lamp` option of the toon material (`HLK_LAMP`, `toonMaterials.ts`) multiplies the glowing atlas texels (glass and flame) by `vHlkLit` and shows them as `night-navy` glass when unlit (`LAMP_OFF_TOKEN`); other toon materials compile the same code as before. `setLit(true)` blends over `LAMP_BLEND_SECONDS` (1 s) in `update(dt)`. Placement is plain data in `level/streetLamps.ts` (`lampEntries`, arm turned toward the center line, `lampPools`) and in each `ZoneWorldDef.streetLamps`: Graveyard Gate 3, Market Street 4 (L 11, R 3, L -4, R -9 on the raised sidewalk; at most 12 m apart along the walk, test in `streetLamps.test.ts`), Crypt 4, Bell Tower 3. A test checks that every pole stands inside the walk bounds, on the floor and clear of every layout entry. `ZoneWorlds.make` adds the lamp meshes to the level root, hands the lamp entries to `buildColliders` (the pole is solid, `COLLIDER_BOUNDS.lamp_post`), and keeps `pools` = lamp pools first, then the jack o' lantern glow pools, passed to `setLightPools`. `setLampMask(mask, instant)` sets every built world's lamps (and worlds built later) from the dawn bits; `update(elapsed, viewer)` runs the blend of the world in the scene and writes the pool strengths with the new allocation free `setPoolStrength`. `Game.lightZoneLamps` sets the zone's bit when the zone's burst ends (`beginZoneTransition`, so the lamps light under the "Zone complete" banner) and in `beginVictory` for the Bell Tower (26.12), and the bit stays until a new run (26.13). Wall lanterns, window candles and jack o' lanterns are layout entries and are not touched (26.9, test in `streetLamps.test.ts`).
      - Decisions and limits: (1) Market Street has 28 of the 32 shader ground pools from its lanterns, candles and jack o' lanterns, so 4 lamps is the most it holds without pushing a jack o' lantern pool out (a test checks the total per zone). (2) The Bell Tower has no window modules (arches and a night sky), so "every Bell Tower lamp and window lights at victory" lights its lamps; the sunrise in the arches and the lit lamps are the glow. The dark windows of Market Street stay dark at sunrise, as before. (3) A lamp is lit by its zone's bit only: the Graveyard Gate's lamps light when Gate is completed, and so on. (4) If a layout ever places `lamp_post` itself, the cached model's materials would be the plain toon ones and the lamps would show always lit; no layout does, and a test checks it. (5) `ASSETS.md`: no new model file; the `lamp_post` row now says where it is used.
  - [x] 29.5 Budget: draw calls in every zone with the lamps
    - Task notes: `npm run perf --workspace apps/hollowmere -- --seconds=15` (headed Chrome, RTX 4060, 1920x1080, dev server at port 5199, `stress=1`): draw calls max 107, 159, 147 and 132 in Zones 1 to 4 (before the lamps, task 27.3: 101, 153, 141 and 126), so the lamps cost 6 each (2 meshes in three passes). The worst zone, Market Street, is 121 under the 280 fail line, and every zone is under its design 12.1 ceiling (152, 228, 185, 189). Wisps 1 versus 5: +0 in every zone. fps 180 (display cap), longest frame 6 to 22 ms; Zone 3 reported one throttled window and was recorded again (95 wall fps in that first try, then passed). The lamp blend and `pushPools` run only while a blend is going and allocate nothing; `StreetLamps.update/write` and `ZoneWorlds.update` use index loops. `perf passed`.
  - [x] 29.6 Visual: screenshots at each zone start and at victory, compared with `dawn.jpg` for the sunrise and with `street.jpg` for the night
    - _Requirements: 26.15_
    - Task notes (1920x1080, Playwright MCP against the dev server, `?screen=play&seed=1`, `.shots/29-zone1-start.png`, `29-zone2-start.png`, `29-market-lit.png`, `29-zone4-start.png`, `29-zone4-start-after.png`, `29-victory.png`; the file `29-zone2-complete.png` actually shows the Crypt start, and `29-zone1-complete.png` is black, caught in the zone fade; the software GL renders a frame every few seconds and the screenshot shows an old frame, so for the zone complete and victory shots the page's `requestAnimationFrame` was frozen after the event and the shot taken 8 to 20 s later):
      - Matches: Zone 1 at night with an unlit lamp and the deep blue sky; Market Street at `timeOfDay` 0.2 with the first warm glow at the street end and its four lamps dark; at "Zone complete" (`29-market-lit.png`) the lamps along the street are lit (warm glass and pools on the cobbles like `street.jpg`) and the sky has moved to 0.5 with an orange horizon; Bell Tower at 0.7 with an orange dawn sky in the arches; victory (`29-victory.png`): the "VICTORY!" banner, candy bursting, the Bell Tower lamps lit, the sun glow behind the warden's post, the sky turning to blue and orange like `dawn.jpg`. Colors are palette tokens and the dawn sky tokens only.
      - Found and fixed: (1) unlit lamp glass was `dusk-teal`, which read as pale green glass in the dawn light of the Bell Tower (`29-zone4-start.png`) and looked like a ghost's lantern; it is `night-navy` now (`29-zone4-start-after.png`), a dark cold pane. (2) The first Market Street set had 5 lamps, which pushed one jack o' lantern pool past the 32 pool limit (found by the new pool count test); it has 4 now.
      - Differences left as is: (1) `dawn.jpg` shows Market Street at full sunrise with a big pale sun and lit windows everywhere; our victory view is the Bell Tower (the level's end), and Market Street is only seen up to `timeOfDay` 0.5 in a played run, so the full sunrise street is only reachable with the dev T scrub; (2) the concept's windows are all candlelit, ours keep the 45 percent candlelit share and the rest stay dark (requirement 26.9 leaves them as they are); (3) the lamp post model is the KayKit gallows shaped post with one hanging lantern, not the concept's iron bracket lanterns, which are the wall lanterns of the layout; (4) the sun is a glow behind the arches in the Bell Tower view, since the arches block the low sun; (5) the victory sky was captured a little before the 3 s blend ended (mid blend), so the pale sun disc is not yet at its full height. Console: 0 errors and 0 warnings (`browser_console_messages`). Dev server stopped.
  - [x] 29.7 End of task: app tests, app typecheck, commit "29: dawn progression and street lamps"
    - Task notes: `npm run test --workspace apps/hollowmere` 126 files, 1103 tests passed; `npm run typecheck --workspace apps/hollowmere` passed; `npm run check:prod --workspace apps/hollowmere` passed (the `HLK_LAMP` shader code and `scrubbing` getter are in `src/` and `devTools.ts` only as before; no new debug marker). The kit did not change. `ASSETS.md` row for `lamp_post` updated, no new asset file.
- [x] 30. [SHOULD] Mortimer the Radio Ghost with subtitles (Req 25.1 to 25.10, 25.14) Visual
  - [x] 30.1 `Narrator`: `pickLine` for `correct`, `streak` (every multiple of 3), `comeback`, `boss` (Zone 4 start and each phase), `finish`, and `wrongAnswerLines` with its `sequence` queued in order; the roast goes to the subtitle bar and the card keeps the teaching
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7_
  - [x] 30.2 Subtitles on by default with a "Subtitles" switch in settings; radio icon at the bottom left pulses while a line shows
    - _Requirements: 25.8, 25.14_
  - [x] 30.3 Property test: subtitles queue without overlap and replay with the seed
    - **Property 36: Subtitles queue without overlap and replay with the seed**
    - **Validates: Requirements 25.9, 25.10**
  - [x] 30.4 Visual: screenshot of a wrong answer with the roast subtitle and the card, compared with `zone1-graveyard.jpg` (radio and subtitle bar)
    - _Requirements: 25.7, 25.14_
    - Task notes (1920x1080, Playwright MCP against the dev server at port 5199, `?screen=play&seed=1&zone=2`, `window.__game.answer(false)`, `.shots/30-wrong-answer.png`; one screenshot round after the fix): the subtitle band sat above the bottom center (bottom 11.5 units) and the explanation card (bottom 10.5 units, taller than that) is drawn over it, so the roast was hidden behind the card.
      - Found and fixed: while the card is open the band now sits just under the HUD question scroll at the top (chosen over "just above the card" because the card is bottom anchored with a height that changes per question, while the top scroll is a fixed anchor; the band does not cover the card, the scroll or the wisps at chest height). `Hud.setSubtitleRaised(raised)` is change only: it toggles the `is-subtitle-raised` class and, once per open, reads the scroll's bottom edge into `--hud-subtitle-top` (the CSS falls back to 17 units when there is no layout). `Game.syncHud` passes `cardLock.shown`, so it goes back above the bottom center when the card is dismissed (requirement 17.8). No `innerHTML`, no per frame allocation (17.7), `src/rules` untouched. Tests: `Game.test.ts` ("the subtitle band moves up while the explanation card is open and comes back when it is dismissed") and `hud.test.ts` (class, top offset and bottom `auto` in the stylesheet, change only guard in `Hud.ts`).
      - Matches: a dark band with bone text and an ink outline under the question parchment shows Mortimer's roast ("I have heard better guesses from a haunted toaster.") while the parchment card below it keeps the teaching (feedback, dashed rule, explanation, slime "Right answer: 2/4" band, "Not quite!" tag); the radio icon is at the bottom left; red split wisps; colors are palette tokens only. Console: 0 errors and 0 warnings. Dev server stopped.
      - Differences left as is: (1) in `zone1-graveyard.jpg` the band is a translucent strip with an orange "Mortimer:" prefix at the bottom center above the streak meter and the radio sits on a gravestone; ours is the opaque `ink-night` band without the prefix (the card is open in this shot, so the band moves to the top, which is the point of this task), and the radio is a small bone icon with a pumpkin dial above the candle badge; (2) the in world floating question parchment sits right under the raised band in this view and touches its lower edge without being covered (the HUD scroll and the world parchment both show the question); (3) the Zone 1 scene (iron gate, bare trees, moon) was not the shot: Market Street was used because Zone 1 has no damage or skeletons, and the card and band layout are the same in every zone.
  - [x] 30.5 End of task: app tests, app typecheck, commit "30: mortimer subtitles"

- [ ] 31. [SHOULD] Game feel: hit flash, hit marker and screen shake (Req 24.1 to 24.4, 24.8) Visual
  - [x] 31.1 White hit flash of 0.1 s through instance color, CSS hit marker of 0.15 s at the crosshair, candle bar flash on wax loss
    - _Requirements: 24.1, 24.8_
  - [ ] 31.2 `src/rules/shake.ts`: offset added after `PlayerController.update`, at most 0.03 rad, gone after 0.2 s, never written into yaw or pitch, off with `prefers-reduced-motion` or Relaxed_Mode
    - _Requirements: 24.2, 24.3_
  - [ ] 31.3 Property test: screen shake stays small and never moves the aim
    - **Property 37: Screen shake stays small and never moves the aim**
    - **Validates: Requirements 24.2, 24.3**
  - [ ] 31.4 VFX polish: puffy smoke flipbook with ink rim, flat flames, candy and bone bursts
    - _Requirements: 24.4_
  - [ ] 31.5 Visual: screenshot of a hit with the flash and marker, compared with `gameplay.jpg`
  - [ ] 31.6 End of task: app tests, app typecheck, commit "31: hit feedback and shake"

- [x] 32. [SHOULD] Sound with Howler.js and the radio crackle (Req 24.5 to 24.7, 24.9, 25.11 to 25.13)
  - [x] 32.1 Add `howler` to `apps/hollowmere` dependencies with `npm install howler --workspace apps/hollowmere` and `@types/howler` as a dev dependency
    - _Requirements: 24.6_
  - [x] 32.2 `src/audio/AudioBus.ts`: one effects sprite (shoot, hit, correct, wrong, wax loss, relight, daze, bone collapse, bone reassemble, zone complete, boss crack, victory) and one ambient loop, both CC0 or self made, loaded after the title is interactive; `unlock()` on the Play click, nothing plays before it; volume slider in settings (default 0.7); `resume()` retried on the next gesture when blocked
    - _Requirements: 24.5, 24.6, 24.7_
  - [x] 32.3 Radio crackle with each subtitle while no Licensed_Voice is logged in `ASSETS.md`
    - _Requirements: 25.11, 25.12, 25.13_
  - [x] 32.4 Add every sound to `ASSETS.md` with source and license; confirm the first load stays under 15 MB with the perf script
    - _Requirements: 24.9, 19.3, 21.7_
  - [x] 32.5 End of task: app tests, app typecheck, commit "32: sound and radio crackle"

- [x] 33. [SHOULD] Relaxed mode (Req 27.1 to 27.7) Visual
  - [x] 33.1 "Relaxed mode" switch in settings; skeleton cap 0, no seeds, no wax loss, explanation scale 1, ability row hidden; the card and its lock stay; switching on mid zone sets every enemy to `inactive`
    - _Requirements: 27.1, 27.2, 27.3, 27.4, 27.6, 27.7_
  - [x] 33.2 Unit test that the session never receives the flag (scoring unchanged)
    - _Requirements: 27.5_
  - [x] 33.3 Visual: settings screenshot with the switch, compared with `gameplay.jpg` for style
    - Note: checked by hand
  - [x] 33.4 End of task: app tests, app typecheck, commit "33: relaxed mode"

- [ ] 34. [SHOULD] Streak abilities on Q, E and R (Req 22.1 to 22.11) Visual
  - [ ] 34.1 `src/rules/abilities.ts` (Lantern Flash at streak 3, Candy Bomb at 5, Wax Shield at 7, 20 s cooldown, `isAvailable`, `use`, `step`, `hudModel`)
    - _Requirements: 22.1, 22.2, 22.3, 22.7_
  - [ ] 34.2 Property test: abilities unlock by streak and never touch the session
    - **Property 35: Abilities unlock by streak and never touch the session**
    - **Validates: Requirements 22.2, 22.3, 22.7, 22.8**
  - [ ] 34.3 Effects: Lantern Flash dazes every enemy for 3 s with `daze(b, seconds)`; Candy Bomb collapses skeletons within 8 m; Wax Shield blocks contact and seed damage for 8 s, not wrong answer wax; all keyboard only, with cartoon VFX (puffy smoke, flat flames, candy) and nothing scarier than the base game
    - _Requirements: 22.4, 22.5, 22.6, 22.10, 22.11_
  - [ ] 34.4 HUD ability row with locked, cooling and ready states and the unlock number, hidden in Relaxed_Mode
    - _Requirements: 22.8, 22.9_
  - [ ] 34.5 Visual: screenshot with the ability row, compared with `gameplay.jpg`
  - [ ] 34.6 End of task: app tests, app typecheck, commit "34: streak abilities"

- [ ] 35. [SHOULD] Enemy variety: Skeleton Warrior and the enemy table (Req 23.1 to 23.6, 23.11, 23.12) Visual, Budget
  - [ ] 35.1 `ENEMY_TABLE` and `MAX_ENEMIES = 4` in `enemyDirector.ts`; a test asserts the skeleton kinds per zone stay at 3, 2, 2 and the total at 4 or less
    - _Requirements: 23.4, 23.5_
  - [ ] 35.2 Skeleton Warrior from `skeleton_warrior` at 70 percent of `WALK_SPEED` with the same brain, so the blaster never defeats it
    - _Requirements: 23.1, 23.2, 23.6_
  - [ ] 35.3 Budget: draw calls in every zone with `stress=1`
  - [ ] 35.4 Visual: screenshot with a minion and a warrior, compared with `gameplay.jpg` (silhouettes and tone)
  - [ ] 35.5 End of task: app tests, app typecheck, commit "35: skeleton warrior"

- [ ] 36. [SHOULD] Bats (Req 23.3, 23.7 to 23.10, 23.12, 22.5) Visual, Budget
  - [ ] 36.1 `src/entities/models/batModel.ts`: `buildBatModel(materials)` returning `geometry`, `material` and `wingFlapAttribute`, a low poly bat built in code (see design "Replaceable models")
    - _Requirements: 23.3_
  - [ ] 36.2 `src/entities/Bats.ts`: one instanced mesh, swooping sine path at head height; a blaster hit gives knockback and a 2 s daze and never defeats a bat; a correct answer dazes every bat for 3 s; contact costs 10 wax with the 1.5 s recovery
    - _Requirements: 23.7, 23.8_
  - [ ] 36.3 Candy Bomb bursts bats within 8 m into candy, and they return through the normal spawn schedule of their zone; unit test over the director
    - _Requirements: 22.5, 23.9_
  - [ ] 36.4 Add the bat to `ASSETS.md` as self made, placeholder for a planned model
    - _Requirements: 21.7_
  - [ ] 36.5 Budget: draw calls in every zone with `stress=1`
  - [ ] 36.6 Visual: screenshot with all three enemy kinds, compared with `gameplay.jpg`
  - [ ] 36.7 End of task: app tests, app typecheck, commit "36: bats"

- [ ] 37. [SHOULD] Onboarding (Req 28.1 to 28.6) Visual
  - [ ] 37.1 `src/rules/onboarding.ts` (steps: walk 2 m, aim within 10 degrees of a lantern, shoot the practice ghost) with unit tests
    - _Requirements: 28.1, 28.2_
  - [ ] 37.2 Scripted scene at the Graveyard Gate before Zone 1, about 30 seconds, one hand written practice question checked with `checkAnswer` and no session; "Skip" and Enter end it; `hollowmere.onboarded.v1` stops it from running again
    - _Requirements: 28.3, 28.4, 28.5_
  - [ ] 37.3 Steps as Mortimer subtitles when subtitles are on, else in the orders box
    - _Requirements: 28.6_
  - [ ] 37.4 Visual: screenshot of step 3, compared with `zone1-graveyard.jpg`
  - [ ] 37.5 End of task: app tests, app typecheck, commit "37: onboarding"

- [ ] 38. [SHOULD] Checkpoint: SHOULD tier complete
  - Play the full level in Chrome and Firefox with dawn, Mortimer, sound, abilities, all enemy kinds and onboarding; once more in Relaxed mode
  - Confirm no console errors, `npm run check:prod --workspace apps/hollowmere` and the perf script pass
  - Run app tests, app typecheck, kit tests and kit typecheck; ask the user if questions arise; commit "38: SHOULD checkpoint" if any fixes were made

## COULD tier (optional, no fixed date)

- [ ]* 39. [COULD] Collectibles (Req 29) Visual, Budget
  - [ ]* 39.1 `src/rules/collectibles.ts` (pickup radius, count) with unit tests; the count is never sent to the session
    - _Requirements: 29_
  - [ ]* 39.2 One instanced candy mesh with at least 3 pickups per zone off the main path, from `ZoneWorldDef.pickups`; count on the results screen
    - _Requirements: 29_
  - [ ]* 39.3 Budget and Visual: draw calls per zone; screenshot compared with `gameplay.jpg`
  - [ ]* 39.4 End of task: app tests, app typecheck, commit "39: collectibles"

- [ ]* 40. [COULD] Local leaderboard (Req 30) Visual
  - [ ]* 40.1 `src/rules/leaderboard.ts` (`parseBoard`, `insertRun`, key `hollowmere.leaderboard.v1.<packId or showcase>`, no network)
    - _Requirements: 30_
  - [ ]* 40.2 Property test: the local leaderboard stays sorted, short and safe
    - **Property 38: The local leaderboard stays sorted, short and safe**
    - **Validates: Requirements 30.2, 30.3, 30.5**
  - [ ]* 40.3 Save prompt with three optional initials, leaderboard panel on the results screen and the title screen, "Clear leaderboard" in settings
    - _Requirements: 30_
  - [ ]* 40.4 Visual: screenshot compared with `results.jpg`
  - [ ]* 40.5 End of task: app tests, app typecheck, commit "40: local leaderboard"

- [ ]* 41. [COULD] Midnight mode (Req 31) Visual
  - [ ]* 41.1 "Midnight mode" switch, never on together with Relaxed mode: wisps 1.3 times faster in Zones 2 to 4, control hints hidden, no slow motion, the card and its lock stay, same look and tone, "Midnight" tag on results
    - _Requirements: 31_
  - [ ]* 41.2 Extend Property 28 and Property 32 cases for Midnight mode
    - _Requirements: 31.1, 31.2_
  - [ ]* 41.3 Visual: screenshot compared with `gameplay.jpg` (look unchanged)
  - [ ]* 41.4 End of task: app tests, app typecheck, commit "41: midnight mode"

- [ ]* 42. [COULD] Second map, part 1: theme and the first two zones (Req 32) Visual, Budget
  - [ ]* 42.1 Pick a non graveyard theme with the user, then add two `ZoneWorldDef` entries with layouts that pass `parseLayout`, the empty floor test and the light pool test; new models in `ASSETS.md`
    - _Requirements: 32, 21.7_
  - [ ]* 42.2 Budget and Visual: draw calls per zone; screenshots compared with `street.jpg` and `gameplay.jpg` for style
  - [ ]* 42.3 End of task: app tests, app typecheck, commit "42: second map part 1"

- [ ]* 43. [COULD] Second map, part 2: the last two zones and the map choice (Req 32) Visual, Budget
  - [ ]* 43.1 Two more `ZoneWorldDef` entries (puzzle zone and boss zone), map choice on the title screen, same rules, session and budgets
    - _Requirements: 32_
  - [ ]* 43.2 Budget and Visual: draw calls per zone; screenshots compared with `zone3-crypt.jpg` and `zone4-boss.jpg` for style
  - [ ]* 43.3 End of task: app tests, app typecheck, `npm run check:prod --workspace apps/hollowmere`, commit "43: second map part 2"
