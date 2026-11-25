# Requirements Document

## Introduction

This spec turns the Hollowmere look test (a walkable, toon rendered street) into the playable flagship game described in section 3 of `.kiro/steering/game-design.md`: a first person shooter where the player shoots the Answer Wisp that holds the right answer, solves crypt puzzles, defeats the Pumpkin Warden and watches night turn into sunrise.

The spec follows `game-design.md`, except for the changes the user approved during review. Those are listed under "Approved deviations from game-design.md" at the end, so that `game-design.md` can be updated later.

### Tiers

Every requirement carries a tier tag in its heading. The document is ordered MUST, then SHOULD, then COULD.

| Tier | Deadline | Requirements | Scope |
|---|---|---|---|
| MUST | November 24, 2026 | 1 to 21 | Kit addition for zone routing, new rounds, streak reset and candle out lines; core shooting loop, wrong answer split and explanation card, skeleton pressure in Zones 2 to 4 (the blaster dazes, a correct answer collapses skeletons into bone piles), candle health that relights instead of game over, all four zones, Pumpkin Warden boss, results screen, gameplay HUD, plus the cross-cutting budgets, debug rules and task rules |
| SHOULD | November 28, 2026 | 22 to 28 | Streak abilities on Q, E and R, enemy variety, game feel, Mortimer with subtitles (voice only with a logged license), dawn progression (+0.1 Time_Of_Day per quota answer) and street lamps lit on zone completion, relaxed mode, onboarding |
| COULD | No fixed date (cut first when time is short; submission deadline is December 4, 2026, 2:00 PM PT) | 29 to 32 | Collectibles, local leaderboard, Midnight mode, a second map |

### Existing baseline (not re-required here)

The look test is done (see `.kiro/specs/look-test`) and the kit is done (see `.kiro/specs/kit-core`). These requirements build on them and do not ask for them again.

In `apps/hollowmere`:
- Rendering: `Renderer` (post stack with ink edge, bloom, grade), shared toon materials, `Sky`, `TimeOfDay` (`set`, `scrub`, values 0 to 1), `Embers`, `LanternLights`, light pools, palette helpers.
- Level: one 40 m street (`STREET_LAYOUT`, `parseLayout`, `buildLevel`, `AssetLoader`, BVH colliders `buildColliders`), houses, cobbles, wall lanterns, window candles, jack o' lanterns.
- Player: `PlayerController` (capsule collision, `teleport`, `look`) and `PlayerInput` (WASD, pointer lock, `setSensitivity`).
- Enemies: `EnemyPreview`, one idle KayKit Skeleton_Minion.
- HUD: `Hud`, `hudModel`, `hudMarkup`, a static mockup that already uses `healthLabel` and `MAX_WAX` from the kit. The mockup shows an ammo readout and ability icons that differ from the game design layout.
- Debug: `Debug` (F3 overlay, P screenshot mode), the T and Shift+T time scrub and the `?cam=` parameter. The time scrub and `?cam=` are gated by `import.meta.env.DEV`. `main.ts` currently creates `Debug` (F3 and P) in all builds; requirement 20 makes it dev only.
- Scripts: `scripts/shot.mjs` for headless 1920x1080 screenshots.

Not yet in the app: shooting, wisps, any kit session, zones beyond the single street, the Crypt and Bell Tower, the boss, audio (Howler.js is named in `tech.md` but not installed), settings, title screen, results screen, pack loading, a built in showcase pack, and `window.__player`. There is no `/api`, no `apps/seance` and no `apps/studio` yet.

### Kit API used (verified against `kit/src/index.ts`)

| Function or value | Signature or shape |
|---|---|
| `validatePack` | `(input: unknown) => { ok: true, pack } or { ok: false, errors }` |
| `createSession` | `(pack, { seed, startDifficulty?, maxQuestions?, comebackGap? }) => SessionState` |
| `next` | `(state, { type: 'answer', response }) => SessionState` |
| `checkAnswer` | `(question, response) => { correct, feedback }` |
| `SessionState` | `current` (`question`, `questionIndex`, `comeback`), `status`, `score`, `streak`, `longestStreak`, `log` |
| `buildReport`, `reportToText`, `reportToJson` | `(session) => LearningReport`, `(report) => string` |
| `healthLabel`, `MAX_WAX` | `(wax) => string`, `100` |
| `pickLine`, `wrongAnswerLines` | `(category, state) => { line, state }`, `(explanation, state, distractorReason?) => { roast, sequence, state, ... }` |
| `answerMarker`, `seedToState` | `(index) => 'circle' or 'square' or 'triangle' or 'diamond'`, `(seed) => number` |
| `STREAK_BONUS_FROM` | `3` (score bonus starts at this streak) |

Facts about the current kit that this spec depends on (verified in `kit/src/engine/session.ts` and `kit/src/ui/narrator.ts`):
- `next` picks the unasked question whose difficulty is closest to the target, with a seeded tie break. Question type plays no part in the pick.
- A wrong answer schedules one comeback, due `comebackGap` answers later (default 2). When no unasked questions are left, pending comebacks are asked at once.
- When every question has been asked and every comeback is done, the session sets `status` to `finished` and `current` to `null`. The kit does not start a new round today.
- `SessionEvent` has one type, `answer`. Only a wrong answer resets `streak`, and there is no event to reset it from outside.
- `NARRATOR_CATEGORIES` are `correct`, `wrong`, `streak`, `comeback`, `boss` and `finish`. None fits "the candle ran out". One `correct` line says the street lamp is back on, and two `boss` lines talk about steps.
- `buildReport` works on a running session as well as a finished one.

Requirement 2 adds the missing pieces to the kit. The kit has no helper for wax, stars, zones or `timeOfDay`. Those stay app level rules in pure modules (requirement 21, item 5).

## Glossary

- **Hollowmere_App**: The game in `apps/hollowmere` (package `hollowmere-game`).
- **Kit**: The `@hlk/kit` package. It owns question packs, validation, answer checking, difficulty, scoring, the learning report, narrator lines and UI tokens.
- **Pack**: A question pack (JSON) that has passed `validatePack`.
- **Showcase_Pack**: The built in fractions pack for grade 5 to 6 that the Hollowmere_App loads when no pack id is given.
- **Session**: The Kit `SessionState` created by `createSession` and advanced by `next`.
- **Type_Filter**: The set of question types the app asks the Kit to prefer when it picks the next question.
- **Zone_Type_Filter**: The Type_Filter of a Zone: Graveyard Gate `multipleChoice`; Market Street `multipleChoice`; The Crypt `numeric`, `order` and `match`; Bell Tower all four types.
- **Fallback_Question**: A question the Kit serves whose type is not in the Type_Filter, because no unasked question of a wanted type was left or because a comeback was due.
- **Round**: One pass through every question of the Pack. A new Round makes every Pack question unasked again.
- **Repeat_Rounds**: The Kit session option that starts a new Round instead of finishing the Session.
- **Streak_Reset_Event**: The Kit session event that sets the Session streak to 0 without answering a question.
- **Answer_Wisp**: A slime green floating ghost that carries a lantern sign with one answer option.
- **Lantern_Blaster**: The brass first person weapon.
- **Explanation_Card**: The card shown after a wrong answer with the Kit feedback and the question explanation.
- **Dismiss_Lock**: The first 1.5 seconds (real time) after the Explanation_Card appears, during which the card cannot be dismissed.
- **Candle**: The player health, 100 wax (`MAX_WAX`).
- **Wax**: The unit of Candle health.
- **Candle_Out**: The moment the Candle reaches 0 wax.
- **Relight_Wax**: The wax the Candle gets back after a Candle_Out: 50.
- **Zone**: One of the four parts of Hollowmere Lane: Graveyard Gate, Market Street, The Crypt, Bell Tower.
- **Zone_Quota**: The number of correct answers that completes a Zone: Graveyard Gate 2, Market Street 3, The Crypt 2, Bell Tower 3 (one per boss phase). 10 correct answers finish the level.
- **Quota_Answer**: A correct answer, as reported by the Kit, that counts toward the Zone_Quota of the current Zone, including a correct answer to a Fallback_Question. Every run has exactly 10 Quota_Answers.
- **Time_Of_Day_Step**: The amount one Quota_Answer adds to Time_Of_Day: 0.1.
- **Zone_Start_Value**: The Time_Of_Day value when a Zone starts: Graveyard Gate 0, Market Street 0.2, The Crypt 0.5, Bell Tower 0.7. Each value equals 0.1 times the Quota_Answers of the earlier Zones.
- **Puzzle_Station**: One of the three puzzles in The Crypt: the order door (candle row), the match door (spirit chains) and the numeric altar (stone keypad).
- **Skeleton**: A cartoon walking enemy that applies gentle pressure in Market Street, The Crypt and the Bell Tower. The Lantern_Blaster only dazes a Skeleton; nothing in the MUST tier defeats or removes one during a Zone.
- **Skeleton_Cap**: The most Skeletons alive at once in a Zone (Bone_Piles included): Graveyard Gate 0, Market Street 3, The Crypt 2, Bell Tower 2.
- **Knockback**: The push a Lantern_Blaster hit gives an enemy: 1.5 meters straight away from the player over 0.2 seconds, stopped by the level colliders.
- **Dazed**: An enemy state in which the enemy does not move toward the player, deals no damage and shows cartoon daze stars. A Lantern_Blaster hit makes a Skeleton Dazed for 2 seconds.
- **Collapse_Radius**: The distance from the player within which a correct answer collapses Skeletons: 10 meters.
- **Bone_Pile**: The comic heap of bones a Skeleton becomes when a correct answer collapses it. A Bone_Pile deals no damage, is not a shootable target and reassembles into a Skeleton after 5 seconds.
- **Pumpkin_Warden**: The boss in the Bell Tower.
- **Boss_Phase**: One of the three parts of the Pumpkin_Warden fight. One correct answer breaks a Boss_Phase.
- **Street_Lamp**: A dedicated lamp (the registered `post_lantern` model) that starts unlit in a Zone and lights when that Zone is completed. It is separate from wall lanterns, window candles and jack o' lanterns, which stay lit at every time of day.
- **Time_Of_Day**: The existing `TimeOfDay` value, 0 (night) to 1 (sunrise).
- **HUD**: The heads up display in `apps/hollowmere/src/ui`.
- **Question_Scroll**: The parchment at top center of the HUD that shows the current question.
- **Streak_Meter**: The flame badge and fill bar at bottom center of the HUD.
- **Results_Screen**: The screen shown after the boss is defeated, built from `buildReport`.
- **Seance_Available**: A build time flag of the Hollowmere_App that is on only when `apps/seance` is deployed. It is off by default.
- **Mortimer**: The narrator, Mortimer the Radio Ghost.
- **Licensed_Voice**: Voice audio from a TTS service whose name and public use license are listed in `ASSETS.md`.
- **Relaxed_Mode**: The settings option with no enemies, no damage and no slow motion.
- **Midnight_Mode**: The COULD tier settings option with faster wisps, fewer hints and no slow motion. It keeps the base game look and tone.
- **Debug_Tools**: The T and Shift+T time scrub, the F3 overlay, the P screenshot mode, the `?cam=` parameter and `window.__player`.
- **Production_Build**: The output of `vite build` for `apps/hollowmere`.
- **Task_Plan**: The `tasks.md` file produced in the tasks phase of this spec.
- **Concept_Image**: An image in `docs/concept/` mapped to a screen in `art-style.md`.

## Requirements

## MUST tier (by November 24, 2026)

### Requirement 1: Kit owns the game logic [MUST]

**User Story:** As a developer, I want every rule of answering, scoring and reporting to come from the Kit, so that Hollowmere and the Séance Tutor behave the same and the Kit stays the single source of truth.

#### Acceptance Criteria

1. THE Hollowmere_App SHALL import game logic only from the `@hlk/kit` package entry, with no import path into `kit/src`.
2. WHEN a pack is loaded, THE Hollowmere_App SHALL pass the pack through `validatePack` and SHALL call `createSession` only when the result is `{ ok: true }`.
3. WHEN the player gives an answer, THE Hollowmere_App SHALL advance the Session with the Kit `answer` event, passing the Zone_Type_Filter added by requirement 2.
4. THE Hollowmere_App SHALL read correctness and feedback only from `checkAnswer` or from the `SessionLogEntry` that `next` appends.
5. THE Hollowmere_App SHALL read score, streak, longest streak and the current question only from the Session.
6. THE Hollowmere_App SHALL obtain the candle label from `healthLabel`, full wax from `MAX_WAX`, answer shape markers from `answerMarker`, narrator lines from `pickLine` and `wrongAnswerLines`, and the results from `buildReport`.
7. THE Hollowmere_App test suite SHALL include a test that fails when an app source file imports from `kit/src` or declares its own version of a Kit function (`checkAnswer`, `pointsForAnswer`, `updateDifficulty`, `buildReport`, `healthLabel`).
8. THE Hollowmere_App SHALL change the Session streak only through Kit events, so that the app holds no streak value of its own.

### Requirement 2: Kit addition for zone routing, new rounds, streak reset and narrator lines [MUST]

**User Story:** As a developer, I want the Kit session to serve questions of the types a zone needs, keep going after the last question, and reset the streak on request, so that Hollowmere can route questions to zones without sub packs and without copying Kit logic into the app.

The exact API (for example a `types` option on `next` and `createSession`, or a separate pick option) is left to the design phase. This is the only Kit change in this spec.

#### Acceptance Criteria

1. THE Kit SHALL let the caller pass a Type_Filter both when the Session picks its first question and when the Session picks each next question.
2. WHEN no Type_Filter is given, THE Kit SHALL behave exactly as before this change, so that every existing Kit test passes without edits.
3. FOR ALL valid packs, seeds and answer sequences, a Session advanced with a Type_Filter that lists all four question types SHALL produce the same states as a Session advanced with no Type_Filter (model based property test).
4. WHEN a Type_Filter is given and at least one unasked question of a wanted type is left, THE Kit SHALL pick the next new question from the unasked questions of the wanted types, using the existing rule of closest difficulty to the target with the seeded tie break.
5. IF a Type_Filter is given and no unasked question of a wanted type is left, THEN THE Kit SHALL pick the next new question from all unasked questions with the same difficulty rule (a Fallback_Question).
6. WHEN a comeback is due, THE Kit SHALL serve the comeback before any new question, whatever the Type_Filter, so that the existing comeback rule still applies.
7. THE Kit SHALL keep the adaptive difficulty rule unchanged under any Type_Filter: two wrong answers in a row lower the target by 1 (minimum 1) and three right answers in a row raise it by 1 (maximum 5).
8. THE Kit SHALL provide the Repeat_Rounds session option, off by default.
9. WHILE Repeat_Rounds is on, WHEN every question has been asked and no comeback is pending, THE Kit SHALL start a new Round by making every Pack question unasked again, and SHALL keep the score, streak, longest streak, difficulty, pending comebacks and log.
10. WHILE Repeat_Rounds is on and the Pack has more than one question, THE Kit SHALL pick a first question of a new Round that differs from the last question asked.
11. WHILE Repeat_Rounds is on and `maxQuestions` is not set, THE Session SHALL keep `status` as `active` with a current question after any number of answers.
12. WHILE Repeat_Rounds is off, THE Kit SHALL finish the Session as before when every question was asked and every comeback is done.
13. WHEN the Kit receives the Streak_Reset_Event, THE Kit SHALL set the Session streak to 0 and SHALL keep the score, longest streak, difficulty, current question, unasked questions, comebacks, generator state and log unchanged.
14. WHEN the Kit receives the Streak_Reset_Event for a finished Session, THE Kit SHALL return the same state.
15. THE Kit SHALL add a narrator category for a Candle_Out (working name `candleOut`, final name in design) with at least 6 kind lines in Mortimer's voice that encourage the player and contain no failure or death wording, and SHALL list the category in `NARRATOR_CATEGORIES`.
16. THE Kit `correct` narrator lines SHALL make no claim that a street lamp relit, and THE Kit `boss` narrator lines SHALL talk about phases or cracks instead of steps of one problem.
17. THE Kit SHALL export the additions from the `@hlk/kit` package entry and SHALL describe them in `kit/README.md`.
18. THE Kit test suite SHALL include unit tests for each criterion above and fast-check property tests showing that: a picked new question is of a wanted type whenever an unasked question of a wanted type was left; a Fallback_Question is picked only when no unasked question of a wanted type was left; difficulty stays within 1 to 5 and follows the existing adaptive rule; every wrong answer to a non comeback question comes back exactly once; within one Round no question is asked twice except as a comeback; and the Streak_Reset_Event changes only the streak.
19. THE Kit SHALL keep no Three.js or DOM dependency after the addition.

### Requirement 3: Pack loading and showcase pack [MUST]

**User Story:** As a player, I want the game to start with a lesson right away, so that I can play a demo without any setup.

#### Acceptance Criteria

1. WHEN the page loads without a `pack` query parameter, THE Hollowmere_App SHALL load the Showcase_Pack.
2. THE Showcase_Pack SHALL be a hand written JSON file in the repository about fractions for grade band 5-6, covering equivalent fractions, adding unlike denominators, fraction of a number and comparing fractions, with sources from OpenStax, and SHALL pass `validatePack` in a test.
3. THE Showcase_Pack SHALL contain between 12 and 16 questions, including at least 6 `multipleChoice` questions of which at least 3 have difficulty 1, and at least 1 `order`, 1 `match` and 1 `numeric` question.
4. WHEN the page URL contains `?pack=<packId>`, THE Hollowmere_App SHALL request that pack by id and SHALL validate it with `validatePack` before play.
5. IF the pack request fails (including while `/api` is not deployed) or `validatePack` returns `{ ok: false }`, THEN THE Hollowmere_App SHALL show an error screen with the readable validation messages and a "Play the demo" button that loads the Showcase_Pack. **Changed by lesson-studio-backend (requirement 2):** this error screen is now only for a bundled pack that fails validation or a town that cannot be built. When a shared lesson (`?pack=<id>`) cannot be loaded or fails validation, the game starts the Showcase_Pack with the lesson picker open and one friendly line, and the technical messages go to the console only.
6. THE Hollowmere_App SHALL render pack text (prompts, options, explanations, titles) with `textContent` or an escaping function so that pack text never runs as markup.
7. THE Hollowmere_App SHALL play any Pack that passes `validatePack`, including packs of 8 or 12 questions, by relying on Fallback_Questions and Repeat_Rounds from requirement 2.

### Requirement 4: Title screen and pause menu [MUST]

**User Story:** As a player, I want a title screen and a pause menu, so that I can start, pause, restart and adjust the game without dead ends.

#### Acceptance Criteria

1. WHEN the Pack is valid, THE Hollowmere_App SHALL show a Title screen with the logo text "HAUNTED HOMEWORK", the subtitle "Tonight in Hollowmere: " followed by the pack title, and the buttons "Play" and "Settings", styled after the Concept_Image `title.jpg`.
2. THE Title screen SHALL show the existing street scene behind the menu with a camera fly through.
3. WHEN the player activates "Play", THE Hollowmere_App SHALL start Zone 1 and request pointer lock.
4. WHEN pointer lock is released during a Zone, THE Hollowmere_App SHALL freeze the game simulation and show a pause menu with "Resume", "Restart level", "Settings" and "Quit to title".
5. WHEN the player activates "Restart level", THE Hollowmere_App SHALL ask for confirmation with the text "Start the level again? This run will not be in the report."
6. WHEN the player confirms "Restart level", THE Hollowmere_App SHALL create a new Session with a new seed and start Zone 1 with the Candle at `MAX_WAX`.
7. THE Settings screen SHALL provide mouse sensitivity (applied through `PlayerInput.setSensitivity`) and a "High contrast answer signs" switch, and SHALL save the values in `localStorage`.
8. THE Hollowmere_App SHALL allow every menu button to be reached and activated with Tab and Enter and SHALL show a visible focus outline.

### Requirement 5: Lantern Blaster and aiming [MUST]

**User Story:** As a player, I want to aim and shoot with a lantern blaster, so that I can pick my answer by shooting it.

#### Acceptance Criteria

1. THE Hollowmere_App SHALL show a crosshair at the screen center while a Zone is active.
2. WHEN the player presses the primary mouse button or Space while the Lantern_Blaster is ready, THE Hollowmere_App SHALL fire one hitscan shot along the camera forward ray against shootable targets and the level colliders.
3. WHEN a wall or prop is closer along the ray than a target, THE Hollowmere_App SHALL treat the shot as a miss.
4. THE Hollowmere_App SHALL allow 0.3 seconds between shots and SHALL allow unlimited shots.
5. THE Hollowmere_App SHALL show the Lantern_Blaster viewmodel at bottom right, brass and riveted wood with glowing orange glass chambers in a cartoon hand, with an inverted hull outline and a recoil animation on every shot.
6. WHEN the player presses the Left Arrow, Right Arrow, Up Arrow or Down Arrow key, THE Hollowmere_App SHALL turn the view at 90 degrees per second so that the game is playable without a mouse.
7. WHEN the player presses digit key N (1 to 8) while an answer target set is on screen, THE Hollowmere_App SHALL fire the Lantern_Blaster at the Nth target counted from left to right on screen.
8. THE viewmodel assets SHALL be listed in `ASSETS.md`.

### Requirement 6: Answer Wisps and the question parchment [MUST]

**User Story:** As a student, I want to see the question and glowing ghosts with my options, so that I know what to shoot.

#### Acceptance Criteria

1. WHEN the current question type is `multipleChoice`, THE Hollowmere_App SHALL spawn one Answer_Wisp per option (3 to 5), floating at chest height and drifting in the Zone.
2. THE Answer_Wisp sign SHALL show the option text and the shape marker returned by `answerMarker(optionIndex)`, so that color is never the only cue.
3. THE Answer_Wisp sign text SHALL be at least 24 pixels tall on screen at 1080p for distances up to 6 meters.
4. WHERE "High contrast answer signs" is on, THE Answer_Wisp sign SHALL use a bone background, ink text and an ink border at least twice as thick as the default.
5. WHEN a question becomes current, THE Hollowmere_App SHALL show its prompt on a large floating parchment above the street and in the Question_Scroll.
6. THE Hollowmere_App SHALL draw all Answer_Wisp bodies with one instanced mesh and SHALL reuse pooled sign textures, with no allocation per frame.
7. WHILE a question is current, THE Answer_Wisps SHALL stay alive until the player shoots one.

### Requirement 7: Correct answer response [MUST]

**User Story:** As a player, I want a clear and rewarding reaction to a right answer, so that I feel the town coming back to life.

#### Acceptance Criteria

1. WHEN the player shoots an Answer_Wisp, THE Hollowmere_App SHALL send the option index to the Kit and SHALL use the Kit result to decide whether the answer is correct.
2. WHEN the Kit reports a correct answer, THE Hollowmere_App SHALL burst the shot Answer_Wisp into light and candy and SHALL remove the other Answer_Wisps of that question.
3. WHEN the Kit reports a correct answer, THE Hollowmere_App SHALL add 1 to the progress of the current Zone shown in the orders box.
4. WHEN the Kit reports a correct answer, THE Hollowmere_App SHALL update the Streak_Meter and the score from the Session.
5. WHEN the Kit reports a correct answer, THE Hollowmere_App SHALL collapse every Skeleton within the Collapse_Radius of the player into a Bone_Pile (requirement 10).
6. WHEN the burst effect ends, THE Hollowmere_App SHALL present the next question from the Session, or complete the Zone when the Zone_Quota is met.
7. WHEN `session.current.comeback` is true, THE Question_Scroll SHALL show a "Rematch" tag on the question.

### Requirement 8: Wrong answer split and explanation card [MUST]

**User Story:** As a student, I want a wrong answer to teach me something, so that I learn why it was wrong.

#### Acceptance Criteria

1. WHEN the Kit reports a wrong answer, THE Hollowmere_App SHALL turn the shot Answer_Wisp blood-candy red and split it into two red wisps.
2. WHEN the Kit reports a wrong answer, THE Hollowmere_App SHALL show the Explanation_Card immediately.
3. THE Explanation_Card SHALL show the Kit feedback of the answer (the distractor reason when the Kit gives one), the question explanation and the text of the correct answer.
4. WHILE the Explanation_Card is shown, THE Hollowmere_App SHALL run the game simulation at 20 percent of normal speed, except in Relaxed_Mode (requirement 27) and Midnight_Mode (requirement 31), which run it at normal speed.
5. WHILE the Dismiss_Lock is running, THE Explanation_Card SHALL ignore key presses and clicks.
6. WHEN the Dismiss_Lock ends, THE Explanation_Card SHALL show the prompt "Press any key to continue".
7. WHEN the player presses any key or clicks after the Dismiss_Lock, THE Hollowmere_App SHALL hide the Explanation_Card, restore normal simulation speed and present the next question from the Session.
8. THE Hollowmere_App SHALL consume the key press or click that dismisses the Explanation_Card, so that the dismissal fires no Lantern_Blaster shot.
9. THE Explanation_Card SHALL be drawn in the HUD layer outside the simulation time scale, and THE Dismiss_Lock SHALL be measured in real time.
10. THE Hollowmere_App SHALL show the Explanation_Card for every wrong answer of every question type, including the order, match and numeric puzzles.

### Requirement 9: Mechanics for all four question types [MUST]

**User Story:** As a player, I want each question type to play differently, so that the puzzles in the Crypt feel like puzzles.

#### Acceptance Criteria

1. WHEN the current question type is `numeric`, THE Hollowmere_App SHALL show a rune altar with a stone keypad and SHALL accept typed digits, "/", ".", space, Backspace and Enter.
2. WHEN the player submits a numeric answer, THE Hollowmere_App SHALL pass the typed text unchanged to the Kit, so that the Kit parses forms such as "3/4", "1 1/2" and "0.75".
3. WHEN the current question type is `order`, THE Hollowmere_App SHALL show one candle per item in a row, labelled with the item text and its number.
4. WHEN the player shoots a candle, THE Hollowmere_App SHALL light it and add its item index to the response, and WHEN every candle is lit THE Hollowmere_App SHALL send the index list to the Kit.
5. WHEN the current question type is `match`, THE Hollowmere_App SHALL show one left spirit and one right spirit per pair.
6. WHEN the player shoots a left spirit and then a right spirit, THE Hollowmere_App SHALL bind them with a chain, and WHEN every left spirit is bound THE Hollowmere_App SHALL send the left to right mapping to the Kit.
7. WHEN the player shoots a bound spirit, THE Hollowmere_App SHALL release its chain.
8. WHEN the Kit reports a wrong answer to an `order`, `match` or `numeric` question, THE Hollowmere_App SHALL reset the puzzle objects and show the Explanation_Card.
9. THE Hollowmere_App SHALL let digit keys 1 to 8 select the Nth candle or spirit, so that puzzles are playable with the keyboard alone.
10. WHEN the Session serves a Fallback_Question in any Zone, THE Hollowmere_App SHALL present the question with the mechanic of its own type from the question type mapping of `game-design.md` (`multipleChoice` Answer_Wisps, `numeric` rune altar, `order` candle row, `match` spirit chains), placed in the current Zone.
11. THE Hollowmere_App SHALL count a correct answer to a Fallback_Question toward the Zone_Quota of the current Zone.

### Requirement 10: Skeleton pressure in Market Street, The Crypt and the Bell Tower [MUST]

**User Story:** As a player, I want a few skeletons shuffling toward me in the Market Street, the Crypt and the Bell Tower, which I can knock back with my blaster and collapse with a right answer, so that answering feels slightly urgent without being scary.

#### Acceptance Criteria

1. WHILE Zone 2, 3 or 4 is active, THE Hollowmere_App SHALL keep up to the Skeleton_Cap of that Zone (Market Street 3, The Crypt 2, Bell Tower 2) walking toward the player at 50 percent of `WALK_SPEED`, spawning a new Skeleton every 8 seconds while fewer than the Skeleton_Cap are alive, with Bone_Piles counted as alive.
2. THE Skeleton SHALL use the KayKit Skeleton_Minion model from the existing `AssetLoader`, with a walk animation, converted to the shared toon material.
3. WHEN a Skeleton that is neither Dazed nor a Bone_Pile touches the player, THE Hollowmere_App SHALL take 10 wax from the Candle and SHALL prevent that Skeleton from dealing damage again for 1.5 seconds.
4. WHEN a Lantern_Blaster shot hits a Skeleton, THE Hollowmere_App SHALL apply the Knockback to that Skeleton and make the Skeleton Dazed for 2 seconds.
5. WHEN a Lantern_Blaster shot hits a Skeleton that is already Dazed, THE Hollowmere_App SHALL apply the Knockback again and restart the 2 second Dazed state of that Skeleton.
6. WHILE a Skeleton is Dazed, THE Skeleton SHALL stay where the Knockback left it, deal no damage and show cartoon daze stars above its head.
7. THE Hollowmere_App SHALL keep a Skeleton in the Zone after any number of Lantern_Blaster hits, so that the Lantern_Blaster never defeats or removes a Skeleton.
8. WHEN the Kit reports a correct answer, THE Hollowmere_App SHALL collapse every Skeleton within the Collapse_Radius of the player into a Bone_Pile, and SHALL restart the reassemble timer of every Bone_Pile within the Collapse_Radius.
9. WHILE a Skeleton is a Bone_Pile, THE Bone_Pile SHALL stay in place, deal no damage and let Lantern_Blaster shots pass through to whatever lies behind it.
10. WHEN a Bone_Pile has lasted 5 seconds, THE Hollowmere_App SHALL reassemble the Bone_Pile into a Skeleton at the same place with a comic reassemble animation of at most 1 second, and SHALL let the reassembled Skeleton deal no damage for 1 second after the animation ends.
11. THE Skeleton SHALL be stopped by the level colliders, during the walk and during the Knockback, and SHALL NOT pass through walls or props.
12. WHEN the Zone_Quota of a Zone is met, THE Hollowmere_App SHALL collapse every Skeleton of that Zone into a Bone_Pile and remove every Bone_Pile of that Zone, before the player is moved to the next Zone or, in the Bell Tower, before the "VICTORY!" banner appears.
13. THE Hollowmere_App SHALL reuse pooled Skeleton instances, with no allocation per frame.
14. WHILE Zone 1 is active, THE Hollowmere_App SHALL keep no Skeletons alive.
15. THE Knockback, Daze, collapse and reassemble effects SHALL use the cartoon VFX of `art-style.md` (bones clattering into a heap, puffy smoke, daze stars), with no blood, no gore and no sudden scare.

Relaxed_Mode (requirement 27, SHOULD tier) spawns no Skeletons in any Zone.

### Requirement 11: Candle health that relights, never game over [MUST]

**User Story:** As a young player, I want my candle to relight when it runs out, so that I never see a game over screen and never lose my place.

#### Acceptance Criteria

1. WHEN a Zone starts, THE Hollowmere_App SHALL set the Candle to `MAX_WAX`.
2. WHEN the Kit reports a wrong answer in Zone 2, 3 or 4, THE Hollowmere_App SHALL take 5 wax from the Candle.
3. THE Hollowmere_App SHALL keep the Candle between 0 and `MAX_WAX` and SHALL show the label returned by `healthLabel(wax)`.
4. WHILE Zone 1 is active, THE Hollowmere_App SHALL take no wax from the Candle.
5. WHEN a Candle_Out happens while an Explanation_Card is shown, THE Hollowmere_App SHALL start the relight after the Explanation_Card is dismissed.
6. WHEN a Candle_Out happens, THE Hollowmere_App SHALL dim the screen for at most 1 second and then set the Candle to Relight_Wax.
7. WHEN a Candle_Out happens, THE Hollowmere_App SHALL send the Streak_Reset_Event to the Session.
8. WHEN a Candle_Out happens, THE Hollowmere_App SHALL show one line from `pickLine` with the Candle_Out narrator category of requirement 2 as a subtitle.
9. WHEN the Candle has been relit, THE Hollowmere_App SHALL let no enemy contact or seed take wax for 3 seconds.
10. WHEN a Candle_Out happens, THE Hollowmere_App SHALL keep the player position, the current question, the Zone progress, Time_Of_Day, the score and the Session log unchanged.
11. THE Hollowmere_App SHALL show no game over screen, no death text and no failure message at any time.

### Requirement 12: Hollowmere Lane zones [MUST]

**User Story:** As a player, I want one level in four clear zones, so that I always know where I am and what to do next.

#### Acceptance Criteria

1. THE Hollowmere_App SHALL provide the level Hollowmere Lane with four Zones in this order: Graveyard Gate, Market Street, The Crypt, Bell Tower.
2. THE Hollowmere_App SHALL build each Zone from a layout checked by `parseLayout` and built by the existing scene builder, reusing the existing street assets, toon materials and BVH colliders.
3. THE Hollowmere_App SHALL create every Session with `startDifficulty` 1, Repeat_Rounds on and no `maxQuestions`.
4. WHEN the Hollowmere_App asks the Session for a question shown in a Zone, THE Hollowmere_App SHALL pass the Zone_Type_Filter of that Zone, including the Zone_Type_Filter of the next Zone for the answer that meets the Zone_Quota.
5. WHEN the Zone_Quota of a Zone is met, THE Hollowmere_App SHALL show a "Zone complete" banner and move the player to the start of the next Zone with a fade of at most 2 seconds.
6. THE orders box SHALL show the goal of the current Zone and its progress as "correct answers so far of Zone_Quota".
7. THE Hollowmere_App SHALL finish loading each Zone in at most 3 seconds after the previous Zone completes, on a mid range laptop.
8. WHEN a full run is played without wrong answers, THE run SHALL take between 5 and 8 minutes from the first question to the Results_Screen.
9. THE Hollowmere_App SHALL match the look of each Zone to its Concept_Image (`zone1-graveyard.jpg`, `gameplay.jpg`, `zone3-crypt.jpg`, `zone4-boss.jpg`), with colors from the palette tokens.
10. THE Hollowmere_App SHALL keep every answer of the Session in the Session log for the whole run, so that the report includes every answer, wrong answers and answers before a Candle_Out included.

### Requirement 13: Zone 1, Graveyard Gate [MUST]

**User Story:** As a first time player, I want a gentle first zone, so that I learn the controls without pressure.

#### Acceptance Criteria

1. THE Graveyard Gate SHALL have a Zone_Quota of 2 correct answers and the Zone_Type_Filter `multipleChoice`.
2. WHEN the Showcase_Pack is played, THE Graveyard Gate SHALL present `multipleChoice` questions of difficulty 1, as picked by the Kit from `startDifficulty` 1.
3. WHILE Zone 1 is active, THE Answer_Wisps SHALL drift at most 0.5 meters per second.
4. WHILE Zone 1 is active, THE Hollowmere_App SHALL show no Skeletons and SHALL take no wax from the Candle.
5. WHEN Zone 1 starts, THE Hollowmere_App SHALL show control hints for move, aim and shoot in the orders box within 20 seconds of the first frame of play.
6. THE Graveyard Gate SHALL show an iron gate and fence, bare trees and gravestones, using the Kenney Graveyard Kit models registered in `kitRegistry` and listed in `ASSETS.md`.

### Requirement 14: Zone 2, Market Street [MUST]

**User Story:** As a player, I want the core loop in a busy street, so that shooting, learning and light all come together.

#### Acceptance Criteria

1. THE Market Street SHALL have a Zone_Quota of 3 correct answers and the Zone_Type_Filter `multipleChoice`.
2. THE Market Street SHALL reuse the existing `STREET_LAYOUT` environment.
3. WHILE Zone 2 is active, THE Hollowmere_App SHALL run the Answer_Wisp loop (requirements 6, 7 and 8) together with the Skeleton pressure (requirement 10) at a Skeleton_Cap of 3.
4. WHEN the Session presents a question of type `numeric`, `order` or `match` in this Zone, THE Hollowmere_App SHALL use the mechanic of requirement 9.

### Requirement 15: Zone 3, The Crypt [MUST]

**User Story:** As a player, I want puzzle doors in the crypt, so that the game changes pace and uses different question types.

#### Acceptance Criteria

1. THE Crypt SHALL have a Zone_Quota of 2 correct answers and the Zone_Type_Filter `numeric`, `order` and `match`.
2. THE Crypt SHALL contain three Puzzle_Stations: the order door, the match door and the numeric altar, each starting closed.
3. WHEN a question becomes current in the Crypt, THE Hollowmere_App SHALL present the question at the closed Puzzle_Station of the same type, or, when that Puzzle_Station is already open or the question is a Fallback_Question of type `multipleChoice`, at the first closed Puzzle_Station along the Crypt path, using the mechanic of the question's own type (requirement 9).
4. WHEN the Kit reports a correct answer at a Puzzle_Station, THE Hollowmere_App SHALL open that Puzzle_Station.
5. WHEN the Kit reports a wrong answer at a Puzzle_Station, THE Puzzle_Station SHALL stay closed, reset its puzzle objects and show the Explanation_Card.
6. WHEN two Puzzle_Stations are open, THE Hollowmere_App SHALL open the exit to the Bell Tower and complete the Zone.
7. THE Crypt layout SHALL include the candle row, the stone keypad altar and the chained spirit pairs, matching the Concept_Image `zone3-crypt.jpg`, with no empty floor area larger than 4 by 4 meters.
8. WHILE Zone 3 is active, THE Hollowmere_App SHALL run the Skeleton pressure (requirement 10) at a Skeleton_Cap of 2.

### Requirement 16: Zone 4, Bell Tower and the Pumpkin Warden [MUST]

**User Story:** As a player, I want a boss fight with three phases, so that the ending feels earned.

#### Acceptance Criteria

1. WHEN Zone 4 starts, THE Hollowmere_App SHALL show the Pumpkin_Warden at the top of the Bell Tower holding a scroll that shows the prompt of the current question.
2. THE Bell Tower SHALL have a Zone_Quota of 3 correct answers, one per Boss_Phase, and the Zone_Type_Filter of all four question types.
3. THE Hollowmere_App SHALL present each boss question with the mechanic of its type (requirement 9), placed in front of the Pumpkin_Warden.
4. THE Hollowmere_App SHALL show a boss health bar at top center with three segments, one per Boss_Phase.
5. WHEN the Kit reports a correct answer in a Boss_Phase, THE Hollowmere_App SHALL crack the pumpkin shell one more stage, empty one segment of the boss health bar and move to the next Boss_Phase.
6. WHEN the Kit reports a wrong answer in a Boss_Phase, THE Pumpkin_Warden SHALL throw at least 3 seeds toward the player at no more than 3 meters per second, with a 0.5 second wind up, and THE Hollowmere_App SHALL show the Explanation_Card.
7. WHEN the Kit reports a wrong answer in a Boss_Phase, THE Hollowmere_App SHALL stay in that Boss_Phase and present the next question from the Session, with the normal Kit comeback rule.
8. WHEN a seed touches the player, THE Hollowmere_App SHALL take 5 wax from the Candle.
9. WHEN the third Boss_Phase is broken, THE Pumpkin_Warden SHALL burst into candy and a "VICTORY!" banner SHALL appear.
10. WHEN the victory banner has been shown for 4 seconds, THE Hollowmere_App SHALL show the Results_Screen.
11. THE Pumpkin_Warden model SHALL use an inverted hull outline and SHALL be listed in `ASSETS.md`.
12. THE Bell Tower SHALL show bells and moonlit arches, matching the Concept_Image `zone4-boss.jpg`.
13. WHILE Zone 4 is active, THE Hollowmere_App SHALL run the Skeleton pressure (requirement 10) at a Skeleton_Cap of 2, until the third Boss_Phase is broken.

### Requirement 17: Gameplay HUD [MUST]

**User Story:** As a player, I want a clear HUD, so that I can see the question, my candle, my streak and my score at a glance.

#### Acceptance Criteria

1. THE HUD SHALL show the orders box at top left, the Question_Scroll at top center, the candle health at bottom left, the Streak_Meter at bottom center and the score at bottom right.
2. THE HUD SHALL remove the static ammo readout from the look test mockup.
3. THE Question_Scroll SHALL show the prompt of the current question on a curled parchment with dark ink text.
4. THE Streak_Meter SHALL show a flame badge with a small ghost, a parchment "STREAK" label, the streak count from `session.streak`, and an orange fill bar with a marker at `STREAK_BONUS_FROM`.
5. THE score display SHALL show `session.score`.
6. THE candle display SHALL show a bar filled to `wax / MAX_WAX` and the label from `healthLabel(wax)` on a parchment tag.
7. THE HUD SHALL update only when a value changes, by setting `textContent`, style or class on existing elements, with no `innerHTML` rebuild and no allocation per frame.
8. THE HUD SHALL reserve the area above the bottom center for subtitles, with subtitles on by default.
9. THE Question_Scroll SHALL be exposed to assistive technology as a polite live region.
10. THE HUD SHALL use Special Elite for orders text, the bold condensed sans for numbers and palette variables for all colors.

### Requirement 18: Results screen [MUST]

**User Story:** As a student and a teacher, I want a results screen with a skill report, so that we know what was mastered and what to revise.

#### Acceptance Criteria

1. WHEN the boss is defeated, THE Hollowmere_App SHALL release pointer lock and show the Results_Screen built from `buildReport(session)`.
2. THE Results_Screen SHALL show the score, the accuracy as a whole percentage, the longest streak and 1 to 3 stars.
3. THE Results_Screen SHALL list every skill from the report with its status shown as "Mastered", "Practising" or "Needs help", and SHALL list the weakest skills with their revision tips.
4. THE Results_Screen SHALL give 3 stars at an accuracy of 90 percent or more, 2 stars at 70 percent or more, and 1 star otherwise.
5. THE Results_Screen SHALL build the report from every answer in the Session log of the run.
6. WHEN the player activates "Play again", THE Hollowmere_App SHALL create a new Session with a new seed and start Zone 1.
7. WHEN the player activates "Share report", THE Hollowmere_App SHALL copy `reportToText(report)` to the clipboard and show a "Report copied" confirmation.
8. IF the clipboard is not available, THEN THE Hollowmere_App SHALL show the report text in a selectable box.
9. WHERE Seance_Available is on, THE Results_Screen SHALL render a "Try Séance Tutor" button that navigates to the Séance Tutor with the same pack id.
10. WHILE Seance_Available is off, THE Results_Screen SHALL render no "Try Séance Tutor" button and no placeholder for it.
11. THE Results_Screen SHALL be built with parchment, 3 stars and wooden buttons, matching the Concept_Image `results.jpg`, and every button SHALL be reachable with Tab and Enter.

A shareable report link (stored through `/api`) is out of scope for this spec. It replaces the text copy once `/api` exists.

### Requirement 19: Performance and render loop budgets [MUST]

**User Story:** As a player on a normal laptop, I want a smooth game that loads fast, so that it feels finished.

#### Acceptance Criteria

1. THE Hollowmere_App SHALL average at least 60 frames per second over a 30 second capture in every Zone at 1080p on a mid range laptop in Chrome, with the maximum number of wisps and enemies of that Zone active.
2. THE Hollowmere_App SHALL render fewer than 300 draw calls per frame across all passes, as shown by `Renderer.drawCalls`.
3. THE Hollowmere_App SHALL keep the first load, from the first request to the first interactive Title screen, under 15 MB.
4. THE Hollowmere_App SHALL run its per frame code (player, wisps, enemies, projectiles, particles, HUD updates, time scale) with no allocation of objects, arrays, closures or strings, verified by a Chrome heap allocation timeline over a 60 second Zone 2 run.
5. THE Hollowmere_App SHALL draw repeated props (wisps, candles, lamps, seeds, candy, particles) with instanced meshes.
6. WHEN the number of Answer_Wisps on screen changes from 1 to 5, THE draw call count SHALL grow by at most 2.
7. THE Hollowmere_App SHALL run in current Chrome and Firefox with no console errors, no TypeScript errors and no failing tests.

### Requirement 20: Debug tools exist only in dev builds [MUST]

**User Story:** As a developer, I want debug tools that never reach players, so that nobody can cheat or see test overlays in the shipped game.

#### Acceptance Criteria

1. WHERE `import.meta.env.DEV` is true, THE Hollowmere_App SHALL provide the T and Shift+T time scrub, the F3 overlay, the P screenshot mode, the `?cam=` parameter and `window.__player`.
2. THE `window.__player` object SHALL expose the `PlayerController` for Playwright tests.
3. THE Hollowmere_App SHALL load the `Debug` class and every other Debug_Tools module only from code guarded by `import.meta.env.DEV`, so that the bundler removes them from the Production_Build.
4. THE Production_Build SHALL contain no `window.__player` assignment, no `debug-overlay` element, no T key scrub handler and no `?cam=` handler.
5. THE Hollowmere_App SHALL include an automated check that runs `vite build`, scans the emitted JavaScript and CSS for the markers `__player`, `debug-overlay` and `hlk-debug`, and fails when any marker is found.
6. WHEN the Production_Build runs in a browser, THE check SHALL confirm that `window.__player` is undefined and that pressing F3 shows no overlay.
7. WHERE any new debug helper is added later (for example skip zone or auto answer), THE helper SHALL follow the same guard and the same check.

### Requirement 21: Task planning constraints for the tasks phase [MUST]

**User Story:** As the developer working with Kiro, I want tasks that fit one session and end clean, so that every task leaves the repo green and committed.

#### Acceptance Criteria

1. THE Task_Plan SHALL name the tier (MUST, SHOULD or COULD) and the requirement numbers of every task in its first line.
2. THE Task_Plan SHALL order tasks so that all MUST tasks come before SHOULD tasks, and SHOULD tasks before COULD tasks, except where a later tier task is a prerequisite.
3. THE Task_Plan SHALL size each task to one deliverable (one system or one screen) that one working session completes.
4. THE Task_Plan SHALL end every task with: tests passing (`npm run test --workspace apps/hollowmere`, and the same for `kit` when the Kit changed), typecheck passing (`npm run typecheck --workspace apps/hollowmere`, and the same for `kit` when the Kit changed), and a git commit.
5. WHERE a task adds pure game state logic (wax, zone progress, Puzzle_Station routing, Skeleton states (walking, Dazed, Bone_Pile, reassembling), Time_Of_Day progression, stars, ability unlock), THE task SHALL put the logic in a module without Three.js or DOM and SHALL add Vitest tests including fast-check property tests.
6. WHERE a task changes what the player sees, THE task SHALL end with a Playwright screenshot at 1920x1080 saved as `.shots/<task id>-after.png`, compared side by side with `docs/concept/gameplay.jpg`, or with the matching Concept_Image from `art-style.md` (`title.jpg` for Title, `zone1-graveyard.jpg`, `zone3-crypt.jpg`, `zone4-boss.jpg`, `dawn.jpg`, `results.jpg`), and the task notes SHALL list the differences found and fixed.
7. WHERE a task adds an asset, THE task SHALL add it to `ASSETS.md`.
8. THE Task_Plan SHALL schedule all MUST tasks to finish by November 24, 2026 and all SHOULD tasks by November 28, 2026.
9. THE Task_Plan SHALL mark COULD tasks as optional.
10. THE Task_Plan SHALL tell the agent to follow `.kiro/steering/agent-rules.md` (file tools only for edits, one simple command at a time, app commands from the repo root with `--workspace`).
11. THE Task_Plan SHALL schedule the Kit addition of requirement 2 before any app task that uses the Type_Filter, Repeat_Rounds, the Streak_Reset_Event or the Candle_Out narrator category.

## SHOULD tier (by November 28, 2026)

### Requirement 22: Streak abilities on Q, E and R [SHOULD]

**User Story:** As a player on a streak, I want special abilities, so that a run of right answers feels powerful.

#### Acceptance Criteria

1. THE Hollowmere_App SHALL bind the Q key to Lantern Flash, the E key to Candy Bomb and the R key to Wax Shield, using the names and icons already in `hudModel`.
2. WHILE `session.streak` is at least the unlock streak of an ability (Q 3, E 5, R 7) and the ability is not cooling down, THE ability SHALL be available.
3. WHEN the player presses an available ability key, THE Hollowmere_App SHALL apply the effect and start a cooldown of 20 seconds.
4. THE Lantern Flash SHALL make every enemy Dazed for 3 seconds.
5. THE Candy Bomb SHALL collapse every Skeleton (any skeleton type) within 8 meters into a Bone_Pile with the rules of requirement 10, and SHALL burst every other enemy within 8 meters into candy, with those enemies returning through the normal spawn schedule of their Zone.
6. THE Wax Shield SHALL absorb all wax loss from enemy contact and seeds for 8 seconds, and SHALL NOT absorb the 5 wax taken for a wrong answer.
7. THE abilities SHALL NOT change the Session score, streak or difficulty and SHALL NOT answer a question or reveal an option.
8. WHEN the streak drops below the unlock streak of an ability, THE HUD SHALL show that ability as locked with its unlock streak.
9. THE HUD SHALL show the ability row next to the Streak_Meter, with the cooling state from `HudAbility.cooling`.
10. THE abilities SHALL be usable with the keyboard alone.
11. THE ability effects SHALL use the cartoon VFX of `art-style.md` (puffy smoke, flat flames, candy) and SHALL look no scarier than the base game, with no gore and no sudden scare.

### Requirement 23: Enemy variety [SHOULD]

**User Story:** As a player, I want different enemies, so that the later zones feel different from the first street.

#### Acceptance Criteria

1. THE Hollowmere_App SHALL provide at least three enemy types: Skeleton Minion (existing), Skeleton Warrior and Bat.
2. THE Skeleton Warrior SHALL walk at 70 percent of `WALK_SPEED` and the Bat SHALL fly in a swooping path at head height.
3. THE Hollowmere_App SHALL take 10 wax for the contact of any enemy type, with the 1.5 second recovery of requirement 10.
4. THE Hollowmere_App SHALL define in one table which enemy types appear in which Zone, with none in Zone 1 and with the Skeleton Minion in Zones 2, 3 and 4 as required by requirement 10.
5. THE Hollowmere_App SHALL keep at most 4 enemies alive at once, Bone_Piles included.
6. THE Hollowmere_App SHALL apply the Skeleton rules of requirement 10 (Knockback and Dazed on a Lantern_Blaster hit, Bone_Pile on a correct answer, never defeated by the Lantern_Blaster) to the Skeleton Warrior.
7. WHEN a Lantern_Blaster shot hits a Bat, THE Hollowmere_App SHALL apply the Knockback and make the Bat Dazed for 2 seconds, without defeating the Bat.
8. WHEN the Kit reports a correct answer, THE Hollowmere_App SHALL make every Bat Dazed for 3 seconds.
9. WHEN the Candy Bomb (requirement 22) bursts a Bat into candy, THE Hollowmere_App SHALL return that Bat through the normal spawn schedule of its Zone.
10. THE Hollowmere_App SHALL give every enemy type a silhouette that reads against the moonlit background and against the other types, checked in a Playwright screenshot.
11. THE Hollowmere_App SHALL list the new enemy models in `ASSETS.md` and keep the load under the 15 MB budget.
12. THE enemy types SHALL keep the cartoon look and tone of `art-style.md` and `product.md` (spooky but funny, never gory, never scary for a 9 year old), checked in the same Playwright screenshot.

### Requirement 24: Game feel [SHOULD]

**User Story:** As a player, I want hits to feel good, so that shooting is satisfying.

#### Acceptance Criteria

1. WHEN a shot hits an Answer_Wisp, enemy or puzzle object, THE Hollowmere_App SHALL flash the target white for 0.1 seconds and show a hit marker at the crosshair for 0.15 seconds.
2. WHEN the player loses wax or the Pumpkin_Warden shell cracks, THE Hollowmere_App SHALL shake the camera for 0.2 seconds with an offset of at most 0.03 radians, without changing the stored aim.
3. WHERE the browser reports `prefers-reduced-motion: reduce` or Relaxed_Mode is on, THE Hollowmere_App SHALL skip the screen shake.
4. THE Hollowmere_App SHALL show comic style puffy smoke sprites, flat flame sprites and candy bursts for the muzzle, wisp bursts, enemy dazes and Bone_Pile collapses, with no blood.
5. THE Hollowmere_App SHALL play sound with Howler.js for shoot, hit, correct, wrong, wax loss, candle relight, daze, bone collapse, bone reassemble, zone complete, boss crack and victory, and SHALL loop one ambient track.
6. THE Hollowmere_App SHALL start audio only after the first user gesture.
7. THE Settings screen SHALL provide a volume slider from 0 to 100 percent, default 70 percent, saved in `localStorage`.
8. THE Hollowmere_App SHALL show a visual cue for every sound that carries game information.
9. THE Hollowmere_App SHALL use only CC0 or self made audio, listed in the Audio table of `ASSETS.md`, within the 15 MB first load budget.

### Requirement 25: Mortimer the Radio Ghost and subtitles [SHOULD]

**User Story:** As a student, I want a funny narrator who teaches me, so that mistakes are fun and useful.

#### Acceptance Criteria

1. WHEN the Kit reports a correct answer, THE Hollowmere_App SHALL show a line from `pickLine('correct', state)`.
2. WHEN the Kit reports a wrong answer, THE Hollowmere_App SHALL show the lines of `wrongAnswerLines(explanation, state, distractorReason)` in the order of its `sequence`, with the explanation always after the roast.
3. WHEN `session.streak` reaches a multiple of 3, THE Hollowmere_App SHALL show a line from `pickLine('streak', state)`.
4. WHEN `session.current.comeback` is true, THE Hollowmere_App SHALL show a line from `pickLine('comeback', state)`.
5. WHEN Zone 4 starts and WHEN a Boss_Phase changes, THE Hollowmere_App SHALL show a line from `pickLine('boss', state)`.
6. WHEN the Results_Screen opens, THE Hollowmere_App SHALL show a line from `pickLine('finish', state)`.
7. THE Hollowmere_App SHALL show every narrator line as a subtitle above the bottom center, on a parchment bar, with subtitles on by default.
8. THE Settings screen SHALL provide a subtitles switch.
9. THE Hollowmere_App SHALL show each subtitle for at least 2 seconds plus 50 milliseconds per character, and SHALL queue lines so that two lines never overlap.
10. THE Hollowmere_App SHALL keep the narrator generator state in the app, seeded with `seedToState(seed)`, so that the same seed gives the same lines.
11. WHERE a Licensed_Voice is included, THE Hollowmere_App SHALL play voice audio for Kit narrator lines only and SHALL still show the subtitle.
12. WHERE no Licensed_Voice is included, THE Hollowmere_App SHALL play a short radio crackle sound (CC0 or self made, listed in `ASSETS.md`) with each narrator subtitle.
13. THE Production_Build SHALL contain only voice audio from a Licensed_Voice.
14. THE HUD SHALL show a radio icon at the bottom left that pulses while Mortimer speaks.

### Requirement 26: Dawn progression and street lamps by zone completion [SHOULD]

**User Story:** As a player, I want every right answer that moves me through the level to bring the sunrise a little closer, and the street lamps to come back on as I clear each zone, so that I can see my progress in the town.

The MUST tier does not depend on this requirement: until it is built, Time_Of_Day keeps its look test behaviour (night, 0, changed only by the dev T and Shift+T scrub) for the whole run. The art-style keyframe colors (0 night, 0.6 dawn, 1 sunrise) stay as they are.

#### Acceptance Criteria

1. WHEN a run starts, THE Hollowmere_App SHALL set Time_Of_Day to 0.
2. WHEN the Kit reports a Quota_Answer, THE Hollowmere_App SHALL add the Time_Of_Day_Step (0.1) to Time_Of_Day, in every Zone and for every Boss_Phase.
3. WHEN the Kit reports a correct answer that is not a Quota_Answer, THE Hollowmere_App SHALL leave Time_Of_Day unchanged.
4. WHEN the Kit reports a wrong answer or a Candle_Out happens, THE Hollowmere_App SHALL leave Time_Of_Day unchanged.
5. WHEN a Zone starts, THE Hollowmere_App SHALL hold a Time_Of_Day target equal to the Zone_Start_Value of that Zone: Graveyard Gate 0, Market Street 0.2, The Crypt 0.5 and Bell Tower 0.7.
6. WHEN the third Boss_Phase is broken, THE Hollowmere_App SHALL blend Time_Of_Day from 0.9 to 1 over 3 seconds.
7. WHEN Time_Of_Day changes for any other Quota_Answer, THE Hollowmere_App SHALL blend the change over 1 second with an ease in and out.
8. WHEN the player confirms "Restart level" or activates "Play again", THE Hollowmere_App SHALL set Time_Of_Day to 0 and set every Street_Lamp to unlit.
9. THE Hollowmere_App SHALL keep the wall lanterns, window candles and jack o' lanterns lit at every Time_Of_Day value.
10. THE Hollowmere_App SHALL place unlit Street_Lamps in every Zone, at least every 12 meters along the walkable path of the Market Street.
11. WHEN a Zone is completed, THE Hollowmere_App SHALL light every Street_Lamp of that Zone, blended over 1 second.
12. WHEN the Pumpkin_Warden is defeated, THE Hollowmere_App SHALL light every Street_Lamp and window glow in the Bell Tower view.
13. THE Hollowmere_App SHALL keep a lit Street_Lamp lit for the rest of the run.
14. THE progression rules SHALL be a pure module without Three.js, with fast-check property tests that show, for any sequence of correct answers, wrong answers, Candle_Outs and zone completions: Time_Of_Day stays within 0 to 1; Time_Of_Day equals 0.1 times the Quota_Answers so far; Time_Of_Day never decreases except on "Restart level" or "Play again"; Time_Of_Day equals the Zone_Start_Value of each Zone when that Zone starts and 1 after the third Boss_Phase; and the lit Street_Lamps are exactly those of the completed Zones.
15. THE Hollowmere_App SHALL show the sunrise look matching the Concept_Image `dawn.jpg` at the victory moment.

### Requirement 27: Relaxed mode [SHOULD]

**User Story:** As a young or anxious player, I want a mode without pressure, so that I can learn at my own pace.

#### Acceptance Criteria

1. THE Settings screen SHALL provide a "Relaxed mode" switch, off by default, saved in `localStorage`.
2. WHILE Relaxed_Mode is on, THE Hollowmere_App SHALL spawn no enemies and no boss seeds.
3. WHILE Relaxed_Mode is on, THE Hollowmere_App SHALL take no wax for wrong answers and SHALL keep the Candle at `MAX_WAX`.
4. WHILE Relaxed_Mode is on and the Explanation_Card is shown, THE Hollowmere_App SHALL run the game simulation at normal speed.
5. WHILE Relaxed_Mode is on, THE Hollowmere_App SHALL keep the Kit scoring, difficulty and report unchanged, and SHALL still show the Explanation_Card for every wrong answer with the Dismiss_Lock.
6. WHILE Relaxed_Mode is on, THE HUD SHALL hide the ability row.
7. WHEN the player switches Relaxed_Mode on during a Zone, THE Hollowmere_App SHALL remove the enemies of that Zone immediately.

### Requirement 28: Onboarding [SHOULD]

**User Story:** As a first time player, I want a short guided start, so that I understand the game within about 30 seconds.

#### Acceptance Criteria

1. WHEN the player activates "Play" for the first time, THE Hollowmere_App SHALL run the onboarding before Zone 1.
2. THE onboarding SHALL teach move, aim and shoot the right Answer_Wisp in three steps, each completed by the player doing the action.
3. THE onboarding SHALL last about 30 seconds and SHALL use one practice question that is not recorded in the Session or the report.
4. WHEN the player presses Enter or clicks "Skip" at any time, THE Hollowmere_App SHALL end the onboarding and start Zone 1.
5. WHEN the onboarding ends, THE Hollowmere_App SHALL save a flag in `localStorage` so that it does not run again.
6. WHERE Mortimer is enabled, THE onboarding steps SHALL be shown as Mortimer subtitles, and WHERE not, THE steps SHALL be shown as text in the orders box.

## COULD tier (no fixed date, cut first)

### Requirement 29: Collectibles [COULD]

**User Story:** As a player, I want to find candy in the town, so that exploring is rewarded.

#### Acceptance Criteria

1. THE Hollowmere_App SHALL place pumpkin colored candy pickups off the main path in each Zone, at least 3 per Zone.
2. WHEN the player walks into a pickup, THE Hollowmere_App SHALL collect it with a short burst and add 1 to the candy count.
3. THE HUD SHALL show the candy count, and THE Results_Screen SHALL show the candy collected of the run.
4. THE collectibles SHALL NOT change the Session score, streak, difficulty or report.
5. THE Hollowmere_App SHALL draw all pickups with one instanced mesh.

### Requirement 30: Local leaderboard [COULD]

**User Story:** As a player, I want to see my best runs, so that I can try to beat them.

#### Acceptance Criteria

1. WHEN the Results_Screen opens, THE Hollowmere_App SHALL offer to save the run with three optional initials.
2. THE Hollowmere_App SHALL store the best 5 runs per pack id in `localStorage` with initials, score, accuracy, stars, date and the mode (normal, relaxed or Midnight), and SHALL send no data over the network.
3. THE leaderboard SHALL sort by score, then by accuracy.
4. THE Hollowmere_App SHALL show the leaderboard on the Results_Screen and on the Title screen.
5. IF the stored leaderboard data cannot be parsed or has the wrong shape, THEN THE Hollowmere_App SHALL ignore it and start an empty leaderboard.
6. THE Settings screen SHALL provide a "Clear leaderboard" button.

### Requirement 31: Midnight mode [COULD]

**User Story:** As a confident student, I want a faster mode, so that I can keep challenging myself.

#### Acceptance Criteria

1. THE Settings screen SHALL provide a "Midnight mode" switch, off by default, that cannot be on together with Relaxed_Mode.
2. WHILE Midnight_Mode is on, THE Answer_Wisps in Zones 2, 3 and 4 SHALL drift 30 percent faster than in normal mode.
3. WHILE Midnight_Mode is on, THE Hollowmere_App SHALL hide the control hints in the orders box.
4. WHILE Midnight_Mode is on and the Explanation_Card is shown, THE Hollowmere_App SHALL run the game simulation at normal speed.
5. WHILE Midnight_Mode is on, THE Hollowmere_App SHALL still show the Explanation_Card for every wrong answer with the Dismiss_Lock, and SHALL keep the Kit scoring, difficulty and report unchanged.
6. WHILE Midnight_Mode is on, THE Hollowmere_App SHALL keep the wax rules of requirement 11, including the relight on a Candle_Out, and SHALL show no game over screen.
7. WHILE Midnight_Mode is on, THE Hollowmere_App SHALL use the same models, colors, VFX, enemies and sounds as normal mode, so that nothing looks or sounds scarier than the base game.
8. THE Results_Screen SHALL show a "Midnight" tag for a Midnight_Mode run, and THE leaderboard SHALL record the mode.

### Requirement 32: Second map [COULD]

**User Story:** As a player, I want a different place to play, so that the game stays fresh after the first run.

#### Acceptance Criteria

1. WHERE a second map is included, THE Hollowmere_App SHALL provide a map with a theme that is not a graveyard, and SHALL offer a map choice on the Title screen.
2. THE second map SHALL use the same four Zone structure, the same Zone_Quotas, the same mechanics for every question type, and the same Kit session.
3. THE second map SHALL be built with `parseLayout`, the shared toon material and the palette tokens.
4. THE second map SHALL meet the budgets of requirement 19.
5. THE second map assets SHALL be listed in `ASSETS.md`.

`game-design.md` describes one level and stays as it is unless the COULD tier is reached.

## Assumptions

These values are proposed here because neither `game-design.md` nor the review answers set them. Please confirm or change them in review.

| Area | Assumption |
|---|---|
| Blaster | Hitscan, 0.3 s between shots, unlimited ammo (the look test ammo readout is dropped), arrow keys turn at 90 degrees per second, digit keys 1 to 8 pick a target |
| Skeletons | 50 percent of `WALK_SPEED`, one spawn per 8 s, 10 wax per contact with 1.5 s recovery. Skeleton_Cap (tunable): Graveyard Gate 0, Market Street 3, The Crypt 2, Bell Tower 2. Zone 3 and 4 use the Skeleton Minion in the MUST tier; requirement 23 may swap in other types |
| Skeleton hit (tunable) | Knockback 1.5 m straight away from the player over 0.2 s, stopped by colliders; Dazed for 2 s; a hit on a Dazed Skeleton restarts both. The Lantern_Blaster never defeats or removes a Skeleton |
| Bone pile (tunable) | A correct answer collapses every Skeleton within a Collapse_Radius of 10 m; the Bone_Pile reassembles after 5 s with an animation of at most 1 s, then deals no damage for 1 more s. A correct answer within 10 m restarts the 5 s. Bone_Piles count toward the Skeleton_Cap |
| Time of day (tunable) | +0.1 per Quota_Answer (10 per run, so 0 to 1). Zone_Start_Values 0, 0.2, 0.5, 0.7. Each step blends over 1 s with an ease in and out; the final 0.9 to 1 step blends over 3 s |
| Easy questions | Zone 1 stays easy because every Session starts at `startDifficulty` 1 and two right answers do not raise the difficulty (three are needed) |
| Zone 1 damage | "No damage" in Zone 1 includes the 5 wax for a wrong answer |
| Comebacks and filters | A due comeback is served before new questions whatever the Type_Filter, so a missed `multipleChoice` question can come back in the Crypt or the Bell Tower and is shown with its own mechanic |
| Crypt routing | A Crypt question goes to the closed Puzzle_Station of its type, otherwise to the first closed Puzzle_Station along the path. Any 2 open Puzzle_Stations open the exit; the third stays closed |
| Candle out | 1 second dim, relight to 50 wax, 3 seconds of no contact or seed damage after the relight, player stays in place |
| Restart level | Asks for confirmation, because the run so far is dropped from the report |
| Run length | 10 correct answers at about 20 to 30 s each, plus travel, zone fades and the boss intro, give about 5 to 8 minutes without wrong answers |
| Boss | Each broken Boss_Phase is a Quota_Answer and adds the normal 0.1 to Time_Of_Day, with no separate boss rule; the third reaches 1. Seed hit costs 5 wax. 4 s of victory before Results |
| Stars | 90 percent accuracy for 3 stars, 70 percent for 2, otherwise 1 |
| App level rules | Wax, stars, zone progress, Puzzle_Station routing, Skeleton states and Time_Of_Day progression stay in pure app modules. Moving them into the Kit for the Séance Tutor is out of scope |
| Abilities | Q, E and R use the names and icons already in `hudModel`. Unlock streaks 3, 5, 7, cooldown 20 s, effects as in requirement 22. Abilities never touch Kit state |
| Game feel | Shake 0.2 s and 0.03 rad, hit flash 0.1 s, hit marker 0.15 s, default volume 70 percent |
| Subtitles | 2 s plus 50 ms per character |
| Midnight mode | "Fewer hints" means the control hints in the orders box are hidden. The Explanation_Card always stays, because the teaching is never removed |
| Settings | Title, Pause and Settings (basics) are in MUST because `game-design.md` lists them as screens and Esc releases pointer lock. Onboarding is SHOULD because Zone 1 already teaches the loop |
| Debug | The P screenshot mode counts as a debug tool and is gated with F3 |
| Séance button | Seance_Available is a Vite build time variable (for example `VITE_SEANCE_URL`, empty means off). The exact name is set in design |

## Approved deviations from game-design.md

`game-design.md` was updated to match on November 19, 2026, so these rules are now part of `game-design.md`.

The user approved these changes during requirements review.

| Area | Old rule (game-design.md) | New rule (this spec) |
|---|---|---|
| Zone 1, Graveyard Gate | 3 easy multiple choice questions | 2 correct `multipleChoice` answers; easy through `startDifficulty` 1 |
| Zone 2, Market Street | 5 to 6 questions | 3 correct answers, `multipleChoice` preferred |
| Zone 3, The Crypt | 2 doors (one `order`, one `match`) plus 1 `numeric` altar, all solved | Three Puzzle_Stations (order door, match door, numeric altar); any 2 solved open the exit |
| Zone 4, boss | A 3 step problem, each step is one question; the scroll holds a word problem | 3 Boss_Phases, each broken by one correct answer to an independent pack question of any type; the scroll shows the current question; the normal comeback rule applies |
| Level length | About 8 to 10 minutes | 10 correct answers finish the level; target 5 to 8 minutes without wrong answers |
| Question supply | Not stated | The Kit prefers the zone's question types and falls back to any type; when every question was asked, a new Round starts |
| Street lamps | A street lamp relights on each correct answer | The Street_Lamps of a Zone light when that Zone is completed |
| Explanation card | Shown for 3 seconds at 20 percent game speed | Stays until a key press or click, cannot be dismissed in the first 1.5 seconds; world at 20 percent speed, normal speed in relaxed mode |
| Candle at 0 | Screen goes dark, narrator line, restart the current zone with full wax | Candle relights to 50 wax, the streak resets, Mortimer says a kind line; no zone restart, no game over |
| Time of day on candle out | Returns to the zone's start value when the zone restarts | Unchanged by a candle out; returns to 0 only on "Restart level" or "Play again" |
| Time of day zone start values | Zone 1 0, Zone 2 0.15, Zone 3 0.35, Zone 4 0.6 | Zone 1 0, Zone 2 0.2, Zone 3 0.5, Zone 4 0.7, sunrise 1 after the third Boss_Phase (3 s blend kept for the last step) |
| Time of day steps | Each correct answer moves a small step toward the next zone's start value; each boss phase cracked adds 0.1 | Every Quota_Answer (boss phases and Fallback_Questions included) adds a flat 0.1; correct answers beyond the quota add nothing; no separate boss rule |
| Skeletons | Zone 2 only; a correct answer stuns all skeletons for 3 seconds | Market Street (up to 3), The Crypt (up to 2) and Bell Tower (up to 2), none in Graveyard Gate or Relaxed_Mode. A blaster hit gives a 1.5 m Knockback and a 2 s daze, and never defeats a Skeleton. A correct answer collapses every Skeleton within 10 m into a comic Bone_Pile that reassembles after 5 s. Skeletons are cleared when each Zone completes |
| Pause menu | Mouse sensitivity, volume, subtitles, relaxed mode, high contrast | Adds a "Restart level" button that starts a new Session at Zone 1 |
| Results "Try Séance Tutor" | Always shown | Hidden until `apps/seance` exists (Seance_Available flag) |
| Results "Share report" | Shareable link for the teacher | Copies `reportToText` for now; becomes a link once `/api` exists (out of scope here) |
| Narrator voice | Voice through a TTS service with a license that allows public use | Voice is SHOULD tier and only with a Licensed_Voice logged in `ASSETS.md`; otherwise subtitles plus a radio crackle sound. Subtitles on by default |
| Harder mode | Not in game-design.md | COULD tier "Midnight mode": faster wisps, fewer hints, no slow motion, same look and tone. Add to game-design.md only if the COULD tier is reached |
| Second map | One level, four zones | Unchanged. A second map stays COULD tier; game-design.md changes only if it is built |
