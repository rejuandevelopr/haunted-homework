# Design Document: Hollowmere Gameplay

## Overview

This design turns the Hollowmere look test into the playable flagship described in `game-design.md` section 3 and in `requirements.md` (requirements 1 to 32). It builds on the code that exists today in `apps/hollowmere` and on `@hlk/kit`, and names every existing module it extends.

The design follows five rules:

1. **The kit decides, the app shows.** Every answer goes through `next` from `@hlk/kit`. The app reads correctness, feedback, score, streak and the current question from the session and its log. The only kit change is the one in requirement 2: a type filter, repeat rounds, a streak reset event and the `candleOut` narrator lines.
2. **Rules are pure modules.** Zone progress, wax and candle out, stars, time of day steps, the skeleton state machine, crypt routing, boss phases, the explanation card lock, the time scale and the screen flow live in `src/rules/`. They import nothing from `three` and touch no DOM, so Vitest and fast-check test them in the existing `node` test environment.
3. **Views render, the input router routes.** Three.js entities, HUD elements and menu screens only draw state they are given. One `InputRouter` sends every key and click to the handler of the current screen, so one press can never fire a shot and dismiss a card at the same time.
4. **Budgets are designed in.** Answer wisps, signs, candles, spirits, seeds, lamps, bones and particles use instanced meshes with fixed draw call counts. Per frame code works on preallocated state. A per zone draw call table and a perf capture script keep the 300 draw call and 60 fps budgets visible.
5. **Debug code never ships.** All debug tools move behind one dynamic import guarded by `import.meta.env.DEV`. A bundle check fails the build when debug markers appear in the production output. Today `main.ts` creates `Debug` in every build and the current `dist` contains `debug-overlay`, so this is a real fix.

### Research and verified facts

These facts come from reading the current code. The design depends on them.

| Fact | Where | Consequence for the design |
|---|---|---|
| `pickNext` filters nothing by type. Ties are broken with one `randomInt` draw over the candidate list built in `unasked` order | `kit/src/engine/session.ts` | A type filter that keeps `unasked` order and keeps every index when all types are wanted gives the same candidates and the same draw, so states stay identical (requirement 2.3) |
| `applyAnswer` calls `advance` with `current` still set to the question just answered | `session.ts` | A new round can avoid the last question by reading `state.current.questionIndex`, with no extra state field |
| When `unasked` is empty, pending comebacks are forced before the session ends | `session.ts` (`forced`) | Repeat rounds start only after comebacks drain, which is what requirement 2.9 asks |
| No session test compares a whole state object or its keys | `kit/test/session*.ts` | Two new state fields (`repeatRounds`, `round`) do not break existing session tests |
| `ui.test.ts` asserts `NARRATOR_CATEGORIES` equals the six current names | `kit/test/ui.test.ts` line 101 | Requirement 2.15 forces one edit of that assertion to seven names. All session tests stay unedited (requirement 2.2) |
| `pickLine` draws `randomInt(state, lines.length)` | `kit/src/ui/narrator.ts` | Replacing lines while keeping each set's length keeps every existing seed to index mapping |
| `checkAnswer` is pure and its `feedback` is the distractor reason for a wrong multiple choice answer, otherwise the explanation | `kit/src/engine/checkAnswer.ts` | The app may call `checkAnswer` before `next` to know whether the answer will meet the zone quota, and choose the type filter for the pick that follows (requirement 12.4) |
| `LearningReport` has `accuracy` (0 to 1), `score`, `longestStreak`, `skills`, `weakest` with `tip`, and works on a running session | `kit/src/report/buildReport.ts` | The results screen needs no session finish: repeat rounds keep the session active |
| `PlayerController` takes `bvh`, `bounds` and `groundHeight` once in its constructor, and its capsule collision is private | `entities/PlayerController.ts` | Zones need a `setWorld` method, and skeletons need the capsule collision extracted into a shared `CapsuleBody` |
| `PlayerInput` handles WASD, pointer lock and `setSensitivity`, with no arrow keys | `entities/PlayerInput.ts` | Arrow key turning is added through a new `setTurnInput` on `PlayerController` |
| `Hud.render` rebuilds `innerHTML` and `HudState` has an `ammo` field | `ui/Hud.ts`, `ui/hudModel.ts` | The HUD is reworked into bind once, set on change (requirement 17.7) and the ammo readout is removed |
| `Debug` is imported statically and created in all builds | `main.ts` | Moved behind a DEV guarded dynamic import (requirement 20.3) |
| `TimeOfDay.set` applies only when the value changes, and fits the shadow frustum to `shadowArea` inside `apply` | `render/timeOfDay.ts` | Switching zones needs a `refresh()` that re-applies the current value after `shadowArea` changes |
| `buildLevel(entries, assets, options)` returns `root`, `bounds`, `lightAnchors`, `pointLights`, `glowPools`, `meshCount` | `level/SceneBuilder.ts` | Each zone is one `buildLevel` result plus its own `buildColliders` BVH |
| `lamp_post` (`post_lantern.glb`) is registered but no layout places it | `level/kitRegistry.ts`, `ASSETS.md` | Street lamps are a new code placed entity, separate from the always lit wall lanterns |
| Only six Kenney Graveyard Kit models are committed; the rest of the kit sits in `asset-packs/` and goes through `npm run assets:optimize` | `git ls-files`, `ASSETS.md` | The Graveyard Gate trees and the Crypt models need registry entries, optimisation and `ASSETS.md` rows |
| Vitest runs in the `node` environment | `vite.config.ts` | Rule modules are tested directly; DOM and WebGL views are checked with screenshots and the Playwright MCP tools |
| `scripts/shot.mjs` drives headless Chrome (SwiftShader) at 1920x1080 with an optional query | `scripts/shot.mjs` | Screenshots of states that need no input use `shot.mjs` with dev only query flags. States that need input use the Playwright MCP tools at 1920x1080 |
| Vite `publicDir` is the whole `/assets` folder | `vite.config.ts` | First load is measured as bytes fetched before the title is interactive, not as `dist` size |

### Design decisions at a glance

| Decision | Choice | Why |
|---|---|---|
| Kit filter API | `types` on `SessionOptions` and on the `answer` event | The filter belongs to the pick that follows that call. No new state to keep in sync |
| Filter for the answer that meets a quota | Call `checkAnswer` first, then pass the next zone's types to `next` | Keeps the kit API small. `checkAnswer` is pure, and correctness is still read from the kit |
| New round | Refill `unasked` inside `pickNext`, exclude the last asked question from the first pick | Satisfies requirements 2.9 and 2.10 with two new fields and no change when `repeatRounds` is off |
| Zones | Four separate built worlds, one in the scene at a time, built once and cached | Keeps each zone under the draw call budget and makes "Restart level" instant |
| Answer wisps | One instanced body mesh plus one instanced sign mesh reading from one canvas atlas | Draw calls do not grow with the number of wisps (requirement 19.6) |
| Hitscan | Pure ray and sphere math in `rules/hitscan.ts`, wall distance from `MeshBVH.raycastFirst` | The hit rule (closest target, walls block) is property testable |
| Skeleton collision | Extract `CapsuleBody` from `PlayerController`, used by player and skeletons | One collision rule, already tested, no copy |
| Viewmodel, boss and bat | Built in code from primitives and existing KayKit parts, with inverted hull outlines, one model module each in `src/entities/models/` | No Blender step is needed now; a Blender model can replace a module later without touching game logic. Listed as self made in `ASSETS.md` |
| Debug gating | One `src/debug/devTools.ts`, loaded with `await import()` inside `if (import.meta.env.DEV)` | Vite replaces `import.meta.env.DEV` with `false` and drops the chunk |

## Architecture

### Layers

```mermaid
flowchart TB
  subgraph Kit["@hlk/kit (no DOM, no Three.js)"]
    K1[validatePack]
    K2["createSession / next<br/>types, repeatRounds, resetStreak"]
    K3[checkAnswer]
    K4[buildReport / reportToText]
    K5["healthLabel, MAX_WAX, answerMarker,<br/>pickLine, wrongAnswerLines, seedToState"]
  end

  subgraph Rules["src/rules (pure, no DOM, no Three.js)"]
    R1[zones + progress]
    R2[candle]
    R3[skeletonBrain + enemyDirector]
    R4[crypt + boss]
    R5[explanationLock + timeScale + blaster]
    R6[screenFlow]
    R7["hitscan, orderPuzzle, matchPuzzle, numericEntry"]
    R8["stars, dawn, subtitles, settings, packRequest, signLayout"]
  end

  subgraph Game["src/game (orchestration)"]
    G1[SessionHost]
    G2[Game]
    G3[QuestionPresenter]
    G4[ZoneWorlds]
    G5[InputRouter]
    G6[packLoader]
    G7[Narrator]
  end

  subgraph Views["Views (Three.js and DOM)"]
    V1["entities: Wisps, SkeletonPool, PumpkinWarden,<br/>Seeds, OrderCandles, MatchSpirits, RuneAltar,<br/>StreetLamps, Blaster, Vfx, WorldScroll"]
    V2["render: Renderer, TimeOfDay, Sky,<br/>LanternLights, Embers, light pools"]
    V3["ui: Hud, screens, ExplanationCard, Subtitles"]
  end

  Input["PlayerInput + InputRouter<br/>(keyboard, mouse, pointer lock)"]

  G1 --> K2
  G1 --> K3
  G2 --> G1
  G2 --> Rules
  G2 --> G3
  G2 --> G4
  G2 --> G7
  G7 --> K5
  G6 --> K1
  G2 --> K4
  G3 --> V1
  G2 --> V2
  G2 --> V3
  Input --> G5
  G5 --> G2
  Rules -. "types only" .-> Kit
```

Dependency rules, enforced by tests:

- `src/rules/**` imports only from `@hlk/kit` and from other rule modules. A test scans these files and fails on any `three`, `three-mesh-bvh`, `postprocessing`, `howler`, `document` or `window` reference.
- No file in `src/` imports from a path containing `kit/src`, and no file declares its own `checkAnswer`, `pointsForAnswer`, `updateDifficulty`, `buildReport` or `healthLabel` (requirement 1.7). The existing re-export in `hudModel.ts` (`export { healthLabel, MAX_WAX }`) is a re-export, not a declaration, and passes.
- Only `src/game/SessionHost.ts` calls `createSession` and `next`. The rest of the app reads the session through `SessionHost.state` (requirement 1.5 and 1.8).

### Rule modules: two styles

Rule modules come in two styles, so that both testability and the allocation free loop hold:

| Style | Used for | Shape |
|---|---|---|
| Event time, immutable | Things that change on an answer, a click or a zone change: `progress`, `crypt`, `boss` phases, `screenFlow`, `settings`, `stars`, `orderPuzzle`, `matchPuzzle`, `numericEntry`, `abilities` unlock | `(state, event) => state`, new objects, like the kit session |
| Per frame, in place | Things that tick every frame: `skeletonBrain`, `enemyDirector` spawn timer, `candle` timers, `explanationLock`, `blaster` cooldown, `dawn` blend, `subtitles` timer, `boss` seed volleys | A plain mutable struct created once, and `step(struct, dt, ctx)` functions that write into it and return nothing or a small enum value |

Per frame modules return effect flags as numbers or reuse a preallocated effects struct, so they never allocate. Tests drive them with fast-check generated event and time sequences.

### Screen state machine

`rules/screenFlow.ts` holds the screen state. `Game` sends it events and reacts to the new state (shows a screen, sets the time scale, requests or releases pointer lock).

```mermaid
stateDiagram-v2
  [*] --> loading
  loading --> title: packReady and worldsReady
  loading --> error: packFailed or packInvalid or assetsFailed
  error --> loading: playDemo or retry
  title --> settings: openSettings
  settings --> title: closeSettings [from title]
  settings --> paused: closeSettings [from paused]
  title --> onboarding: play [first time, SHOULD]
  title --> playing: play [onboarding done or skipped]
  onboarding --> playing: onboardingDone or skip
  playing --> explanation: wrongAnswer
  explanation --> playing: dismiss [lock over]
  playing --> paused: pointerUnlocked or escape or blur
  explanation --> paused: pointerUnlocked or escape or blur
  paused --> playing: resume [resumeTo playing]
  paused --> explanation: resume [resumeTo explanation]
  paused --> settings: openSettings
  paused --> confirmRestart: restartLevel
  confirmRestart --> paused: cancel
  confirmRestart --> playing: confirm [new session, Zone 1]
  paused --> title: quitToTitle
  playing --> zoneTransition: zoneComplete [zones 1 to 3]
  zoneTransition --> playing: transitionDone
  playing --> victory: bossDefeated
  victory --> results: after 4 s
  results --> playing: playAgain [new session, Zone 1]
```

Notes on the states:

- `explanation` is a screen state, not a flag, so the input router knows to route every key and click to the card. `paused` stores `resumeTo` (`playing` or `explanation`) so that releasing the pointer during a card never drops the card.
- `confirmRestart` is a sub-state of the pause menu. It shows "Start the level again? This run will not be in the report." (requirement 4.5).
- `settings` stores `returnTo` (`title` or `paused`).
- The candle out dim and relight is not a screen state. It is a sub-state of the `candle` rule module while the screen is `playing`, because play continues during it.
- "Quit to title" keeps the session but the next "Play" starts a new session, so a quit run never reaches a report.
- `results` → "Try Séance Tutor" navigates away and is only rendered when `Seance_Available` is on.

Time scale by screen (`rules/timeScale.ts`):

| Screen | Simulation scale | Notes |
|---|---|---|
| `playing` | 1 | |
| `explanation` | 0.2, or 1 in Relaxed_Mode and Midnight_Mode | Requirement 8.4. The card and its lock use real time |
| `paused`, `confirmRestart`, `settings` (from pause) | 0 | Requirement 4.4 |
| `zoneTransition` | 0 for enemies and wisps, real time for the fade | Skeletons are already cleared |
| `victory` | 1 for VFX and the dawn blend, player input off | |
| `title`, `onboarding`, `results`, `loading`, `error` | Title: fly through camera only. Results: scene frozen behind the parchment | |

### Frame loop

`main.ts` becomes a thin bootstrap that builds the renderer, the zone worlds and `Game`, then runs one `setAnimationLoop`. The order inside `Game.frame(realDt)` is fixed:

```
realDt  = timer delta, clamped to 0.1 s
input   : router applies held turn keys (arrow keys) to the player
lock    : explanationLock.step(realDt)            real time
scale   : simDt = realDt * timeScale(screen, settings)
player  : player.update(simDt)
targets : wisps, puzzle objects, skeletons, boss write their spheres into TargetSet
enemies : enemyDirector.step + skeletonBrain.step(simDt) + SkeletonPool.sync
boss    : boss volleys and Seeds.update(simDt), seed vs player test
candle  : candle.step(simDt, realDt) -> effects (relight, resetStreak, line)
dawn    : dawn.step(realDt) -> timeOfDay.set(value)      (SHOULD)
views   : Wisps/Vfx/StreetLamps/Blaster update, lanternLights.update(camera.position)
hud     : hud.sync(frameModel)  change only
render  : renderer.render(realDt)
dev     : devTools.endFrame(realDt)   only when loaded (DEV)
```

Answer handling, zone changes and screen changes run in event handlers outside this loop. They may allocate (kit `next` returns new objects), because they run on input, not every frame.

### Answer flow

```mermaid
sequenceDiagram
  participant P as Player
  participant IR as InputRouter
  participant G as Game
  participant QP as QuestionPresenter
  participant SH as SessionHost
  participant Kit as @hlk/kit
  participant R as rules
  participant V as Views and HUD

  P->>IR: click or Space (or digit N)
  IR->>G: fire()
  G->>R: blaster.tryFire, hitscan.firstHit
  G->>QP: onHit(target)
  QP-->>G: response ready (option index, order list, mapping, typed text)
  G->>Kit: checkAnswer(question, response) (preview of correctness)
  G->>R: progress.typesForNextPick(progress, correct)
  G->>SH: answer(response, types)
  SH->>Kit: next(state, {type: 'answer', response, types})
  Kit-->>SH: new state (log entry appended)
  SH-->>G: last log entry (correct, feedback)
  G->>R: progress.apply, candle.onWrongAnswer, crypt or boss update
  alt correct
    G->>V: burst, collapse skeletons within 10 m, HUD progress
    G->>QP: present(session.current) after the burst, or zone complete
  else wrong
    G->>V: red split, explanation card, seeds in Zone 4
    G->>R: screenFlow wrongAnswer
  end
```

The log entry from `next` is the source of truth for correctness (requirement 1.4). The `checkAnswer` preview only chooses the type filter. Both calls run the same pure kit function on the same input, so they always agree. A unit test asserts that agreement for every showcase question.

## Components and Interfaces

### 1. Kit addition (requirement 2)

This is the only change to `/kit`. It touches `kit/src/engine/session.ts`, `kit/src/ui/narrator.ts`, `kit/src/index.ts` (no new names to export beyond the widened types, see below) and `kit/README.md`.

#### 1.1 API

```ts
// kit/src/engine/session.ts

export interface SessionOptions {
  readonly seed: number;
  readonly startDifficulty?: number;
  readonly maxQuestions?: number;
  readonly comebackGap?: number;
  /**
   * Question types to prefer for the first question. Undefined or empty means
   * no preference. When no unasked question of these types is left, any type is used.
   */
  readonly types?: readonly QuestionType[];
  /**
   * When true, the session starts a new round (every question unasked again)
   * instead of finishing. Default false.
   */
  readonly repeatRounds?: boolean;
}

export interface SessionState {
  // ...every existing field, unchanged...
  /** Copy of `options.repeatRounds` (false when not given). */
  readonly repeatRounds: boolean;
  /** 1 for the first round, +1 each time a new round starts. */
  readonly round: number;
}

export type SessionEvent =
  | {
      readonly type: 'answer';
      readonly response: AnswerResponse;
      /** Types to prefer for the question picked after this answer. Same rules as `SessionOptions.types`. */
      readonly types?: readonly QuestionType[];
    }
  | { readonly type: 'resetStreak' };
```

Names exported from `@hlk/kit` do not change: `SessionOptions`, `SessionState` and `SessionEvent` are already exported, and their new members come with them. The Candle_Out category is exported through `NARRATOR_CATEGORIES`, `NARRATOR_LINES` and the `NarratorCategory` type. Requirement 2.17 is met by these widened exports plus a README section.

The final name of the narrator category is **`candleOut`**.

#### 1.2 Changes in `session.ts`

`pickNext(state)` becomes `pickNext(state, types)`. `advance(state)` becomes `advance(state, types)`. `createSession` passes `options.types`; `applyAnswer` passes `event.types`.

```ts
function pickNext(state: SessionState, types: readonly QuestionType[] | undefined): Pick | null {
  if (state.maxQuestions !== null && state.answered >= state.maxQuestions) return null;

  // 1. Comebacks first, whatever the filter (unchanged code).
  const due = state.comebacks.find((c) => c.dueAt <= state.answered);
  const forced = state.unasked.length === 0 ? state.comebacks[0] : undefined;
  const comeback = due ?? forced;
  if (comeback !== undefined) return /* unchanged comeback pick, round unchanged */;

  // 2. New round when everything was asked and no comeback is pending.
  let unasked = state.unasked;
  let round = state.round;
  let exclude = -1;
  if (unasked.length === 0) {
    if (!state.repeatRounds) return null;                 // unchanged finish
    unasked = state.pack.questions.map((_, i) => i);      // every question unasked again
    round += 1;
    if (unasked.length > 1 && state.current !== null) exclude = state.current.questionIndex;
  }

  // 3. Eligible pool: the round start excludes the last asked question.
  const eligible = exclude < 0 ? unasked : unasked.filter((i) => i !== exclude);
  // 4. Type filter with fallback. filter() keeps unasked order.
  const wanted = types !== undefined && types.length > 0
    ? eligible.filter((i) => types.includes(questionAt(state.pack, i).type))
    : eligible;
  const pool = wanted.length > 0 ? wanted : eligible;

  // 5. Unchanged rule: closest difficulty to the target, seeded tie break, over `pool`.
  // ...existing loop, iterating `pool` instead of `state.unasked`...
  return {
    current: { question, questionIndex: chosen, comeback: false },
    unasked: unasked.filter((i) => i !== chosen),
    comebacks: state.comebacks,
    rngState: draw.state,
    round,
  };
}
```

`Pick` gains `round`, and `advance` writes it into the state. `createSession` sets `repeatRounds: options.repeatRounds ?? false` and `round: 1`.

`next` gets a second case:

```ts
export function next(state: SessionState, event: SessionEvent): SessionState {
  if (state.status === 'finished' || state.current === null) return state;   // unchanged guard, also covers 2.14
  switch (event.type) {
    case 'answer':
      return applyAnswer(state, state.current, event.response, event.types);
    case 'resetStreak':
      return state.streak === 0 ? state : { ...state, streak: 0 };
  }
}
```

`resetStreak` keeps `difficulty` (including its `rightInRow` and `wrongInRow` runs), `score`, `longestStreak`, `current`, `unasked`, `comebacks`, `rngState`, `round` and `log` (requirement 2.13). It writes no log entry, so the report is unchanged.

#### 1.3 Why behaviour without a filter is identical (requirements 2.2, 2.3, 2.12)

- Without `types` and with `repeatRounds` off, step 2 returns `null` exactly where the old code did, `exclude` stays `-1`, `eligible` is `state.unasked`, `wanted` is `eligible`, and `pool` is `state.unasked`. The difficulty loop sees the same indices in the same order and makes the same single `randomInt` call, so `current`, `unasked` and `rngState` are the same as before.
- With `types` listing all four types, `eligible.filter(...)` keeps every index in the same order, so `pool` holds the same values in the same order. Only the array identity differs, and the state is plain data, so `toEqual` on whole states holds.
- The comeback branch is not touched, so comeback timing is the same under any filter (requirement 2.6).
- Difficulty updates are untouched: `applyAnswer` still calls `updateDifficulty` once per answer (requirement 2.7).
- The new fields `repeatRounds` and `round` are present in both sessions of the model test, with the same values.

The model based property test (requirement 2.3) runs two sessions side by side over generated packs, seeds and answer sequences, one with `types: QUESTION_TYPES` on every call and one with no `types`, and compares the states with `toEqual` after every step.

#### 1.4 How a new round avoids repeating the last question (requirement 2.10)

When `pickNext` refills `unasked`, `state.current` still holds the question that was just answered (`applyAnswer` spreads the old state and calls `advance` before replacing `current`). Its index is removed from the eligible pool for this one pick only. It stays in `unasked`, so it is still asked later in the new round, which keeps "every question unasked again" true (requirement 2.9). With a one question pack, `exclude` stays `-1`.

Precedence: the exclusion applies before the type filter. If the only question of a wanted type is the one just asked, the first pick of the new round is a Fallback_Question of another type. The property for requirements 2.4 and 2.5 is therefore stated over the eligible pool: "a picked new question is of a wanted type whenever the eligible pool held a question of a wanted type".

#### 1.5 Narrator changes (requirements 2.15 and 2.16)

- `NARRATOR_CATEGORIES` becomes `['correct', 'wrong', 'streak', 'comeback', 'boss', 'finish', 'candleOut']`. New categories go at the end, so code that iterates the list keeps its old order.
- `NARRATOR_LINES.candleOut` has 6 lines. Draft text, checked against `findUnsafeWords` and a no failure word list (`die`, `dead`, `death`, `game over`, `fail`, `lose`, `lost`, `kill`):
  1. "Your candle went out. Happens to the best of us. Here, have a fresh flame."
  2. "Whoops, lights out. I relit it for you. Don't tell anyone I'm nice."
  3. "Little puff of smoke there. You're still here, and so is the question."
  4. "New wick, same brave night watch. Keep going."
  5. "The candle needed a breather. So did I. Back to it."
  6. "Relit and ready. The ghosts didn't even notice."
- In `correct`, "Bullseye. The street lamp is back on. You did that." becomes "Bullseye. Another ghost goes home. You did that." The set keeps 8 lines.
- In `boss`, "Three steps, one pumpkin. Take them one at a time." becomes "Three cracks and he's done. Take them one at a time.", and "Last step. Don't think about the pumpkin pie, think about the maths." becomes "Last crack. Don't think about the pumpkin pie, think about the maths." The set keeps 6 lines.
- Keeping the set lengths keeps every seed to line index mapping, so the narrator tests that pick by seed stay valid.
- `kit/test/ui.test.ts` line 101 (`expect([...NARRATOR_CATEGORIES]).toEqual([...six names])`) must change to the seven names. This is the one edit to an existing kit test, and requirement 2.15 forces it. Session tests are not edited.

#### 1.6 README

`kit/README.md` gets a section "Zones, rounds and streak reset" with a short example:

```ts
let session = createSession(pack, { seed, startDifficulty: 1, repeatRounds: true, types: ['multipleChoice'] });
session = next(session, { type: 'answer', response: 2, types: ['numeric', 'order', 'match'] });
session = next(session, { type: 'resetStreak' });
```

and one line each for the `candleOut` category and the fallback rule. The "What is in the kit" table gets the new options.

### 2. Session host and pack loading (requirements 1 and 3)

#### `src/game/SessionHost.ts`

The only place that calls `createSession` and `next`.

```ts
export class SessionHost {
  get state(): SessionState;
  /** Last log entry, or null before the first answer. */
  get lastEntry(): SessionLogEntry | null;
  start(pack: QuestionPack, seed: number, types: readonly QuestionType[]): void;
  // createSession(pack, { seed, startDifficulty: 1, repeatRounds: true, types })   (requirement 12.3, no maxQuestions)
  answer(response: AnswerResponse, types: readonly QuestionType[]): SessionLogEntry;
  // next(state, { type: 'answer', response, types }); returns state.log.at(-1)
  resetStreak(): void;   // next(state, { type: 'resetStreak' })
}
```

The seed of a new run comes from `crypto.getRandomValues` (one `Uint32Array(1)` per run). In dev builds `?seed=<n>` overrides it for repeatable screenshots.

#### `src/rules/packRequest.ts` (pure)

```ts
export type PackRequest = { kind: 'showcase' } | { kind: 'remote'; id: string } | { kind: 'badId'; raw: string };
export const PACK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export function resolvePackRequest(search: string): PackRequest;
```

The id is checked at the trust boundary before it is used in a URL. A bad id goes straight to the error screen.

#### `src/game/packLoader.ts`

```ts
export type PackLoadResult =
  | { ok: true; pack: QuestionPack; packId: string | null }    // packId null for the showcase
  | { ok: false; reason: 'network' | 'notFound' | 'tooLarge' | 'notJson' | 'badId' | 'invalid'; messages: readonly string[] };
export async function loadPack(request: PackRequest, fetchFn?: typeof fetch): Promise<PackLoadResult>;
```

- Showcase: `import showcase from '../content/showcase-fractions.json'` (bundled, no request), then `validatePack(showcase)`. The tech rule "every pack passes validatePack before an app loads it" applies to the hand written pack too.
- Remote: `GET ${import.meta.env.VITE_API_BASE ?? '/api'}/pack/${encodeURIComponent(id)}` with an 8 second `AbortController` timeout, a 1 MB size cap (checked on `content-length` and on the text length), `JSON.parse` in a `try`, then `validatePack`. The endpoint shape is an assumption for the future `/api` spec; until `/api` exists every remote request fails and shows the error screen with "Play the demo" (requirement 3.5).
- Messages come from `ValidationError.message`. The error screen writes them with `textContent` (requirement 3.6).

#### Showcase pack: `src/content/showcase-fractions.json`

Hand written, grade band `5-6`, subject `math`, topic "Fractions", title "Fractions", sources from OpenStax *Prealgebra 2e* (chapter 4, Fractions, CC BY 4.0). The `kit/test/fixtures/fractions-grade5.json` fixture is a starting point for the wording.

| Type | Count | Difficulty | Skills |
|---|---|---|---|
| `multipleChoice` | 8 | 4 at 1, 2 at 2, 2 at 3 | equivalent fractions, comparing fractions, adding unlike denominators, fraction of a number |
| `numeric` | 2 | 2 and 3 | adding unlike denominators ("1/2 + 1/3"), fraction of a number ("3/4 of 20") |
| `order` | 2 | 2 and 3 | comparing fractions (order smallest to largest) |
| `match` | 2 | 2 and 3 | equivalent fractions (match 1/2 to 2/4 and so on) |

14 questions in total, which meets requirement 3.3 (12 to 16, at least 6 multiple choice with at least 3 at difficulty 1, at least one each of `order`, `match` and `numeric`). Every multiple choice distractor has a `distractorReasons` entry based on a common mistake (adding denominators, comparing numerators only, and so on). `src/content/showcase.test.ts` asserts `validatePack(showcase).ok`, the counts above and the four skill tags.

### 3. Rule modules (`src/rules/`, pure)

#### 3.1 Zones and progress (`zones.ts`, `progress.ts`)

```ts
export type ZoneId = 'graveyardGate' | 'marketStreet' | 'crypt' | 'bellTower';

export interface ZoneRule {
  readonly id: ZoneId;
  readonly name: string;                 // "Graveyard Gate", ...
  readonly quota: number;                // 2, 3, 2, 3
  readonly types: readonly QuestionType[];
  readonly skeletonCap: number;          // 0, 3, 2, 2
  readonly startTimeOfDay: number;       // 0, 0.2, 0.5, 0.7 (derived and asserted, see below)
  readonly wrongAnswerWax: number;       // 0, 5, 5, 5
  readonly wispMaxSpeed: number;         // 0.5 m/s in zone 1, 1.2 m/s otherwise
}
export const ZONES: readonly [ZoneRule, ZoneRule, ZoneRule, ZoneRule];
export const TOTAL_QUOTA = 10;           // sum of quotas, asserted in a test

export interface RunProgress {
  readonly zoneIndex: 0 | 1 | 2 | 3;
  readonly correctInZone: number;        // Quota_Answers in this zone so far
  readonly quotaAnswers: number;         // Quota_Answers in the run so far (0 to 10)
  readonly levelComplete: boolean;
}
export type ProgressOutcome = 'none' | 'counted' | 'zoneComplete' | 'levelComplete';

export function startRun(): RunProgress;
export function applyAnswer(p: RunProgress, correct: boolean): { progress: RunProgress; outcome: ProgressOutcome };
export function enterNextZone(p: RunProgress): RunProgress;       // after the transition
export function typesForNextPick(p: RunProgress, correct: boolean): readonly QuestionType[];
// correct and the answer meets the quota -> next zone's types (Bell Tower keeps its own); otherwise this zone's types
```

- A correct answer adds 1 to `correctInZone` and `quotaAnswers` only while `correctInZone < quota`. Once the quota is met, the zone is complete and `Game` stops presenting questions there, so "correct answers beyond a zone goal add nothing" holds by construction and is still checked by a property.
- A Fallback_Question counts like any other question (requirement 9.11): `applyAnswer` does not look at the type.
- `startTimeOfDay` is the sum of the earlier quotas times 0.1. A test asserts the table matches `0, 0.2, 0.5, 0.7`.

#### 3.2 Candle (`candle.ts`, per frame, in place)

```ts
export const RELIGHT_WAX = 50;
export const CONTACT_WAX = 10;
export const SEED_WAX = 5;
export const DIM_SECONDS = 1;            // real time
export const RELIGHT_GRACE_SECONDS = 3;  // sim time, contact and seeds only

export type CandlePhase = 'lit' | 'outWaiting' | 'dimming';
export interface Candle {
  wax: number;
  phase: CandlePhase;
  dimLeft: number;
  graceLeft: number;
}
export const CandleEffect = { None: 0, StartDim: 1, Relit: 2 } as const;   // plain object, no enum syntax
export type CandleEffect = (typeof CandleEffect)[keyof typeof CandleEffect];

export function createCandle(): Candle;                              // wax = MAX_WAX
export function resetForZone(c: Candle): void;                       // wax = MAX_WAX, phase lit (requirement 11.1)
export function damage(c: Candle, amount: number, source: 'contact' | 'seed' | 'wrong', cardShown: boolean): CandleEffect;
export function onCardDismissed(c: Candle): CandleEffect;            // outWaiting -> dimming
export function step(c: Candle, realDt: number, simDt: number): CandleEffect;
```

- `wax` is clamped to `0..MAX_WAX` after every change (requirement 11.3).
- `damage` with `source` `contact` or `seed` is ignored while `graceLeft > 0` or while not `lit` (requirement 11.9). `wrong` damage is not covered by the grace, because requirement 11.9 names only contact and seeds.
- When `wax` reaches 0: if the card is shown, `phase` becomes `outWaiting` and nothing else happens (requirement 11.5); otherwise `phase` becomes `dimming` and `StartDim` is returned.
- `step` counts `dimLeft` down in real time. At 0 it sets `wax = RELIGHT_WAX`, `graceLeft = RELIGHT_GRACE_SECONDS`, `phase = 'lit'` and returns `Relit`.
- On `StartDim`, `Game` sends `SessionHost.resetStreak()` (requirement 11.7) and queues `pickLine('candleOut', narratorState)` as a subtitle (requirement 11.8). On `Relit` the HUD candle bar fills to 50. Nothing in this module touches position, question, progress, time of day, score or log (requirement 11.10).
- Zone rules and settings decide what damage reaches the candle: Zone 1 sends no damage of any kind (requirement 11.4, 13.4), and Relaxed_Mode sends none at all (requirement 27.3).

#### 3.3 Stars (`stars.ts`)

```ts
export function accuracyPercent(accuracy: number): number;   // Math.floor(clamp(accuracy, 0, 1) * 100)
export function starsFor(accuracy: number): 1 | 2 | 3;       // >= 0.9 -> 3, >= 0.7 -> 2, else 1
```

The displayed percent is floored, so a shown "90%" always means 3 stars and a shown "89%" always means 2. A property checks this agreement.

#### 3.4 Skeleton brain (`skeletonBrain.ts`, per frame, in place)

```ts
export type SkeletonMode = 'inactive' | 'walking' | 'knockback' | 'dazed' | 'collapsing' | 'bonePile' | 'reassembling' | 'recovering';
export interface SkeletonBrain {
  mode: SkeletonMode;
  x: number; z: number;               // feet position, written back by CapsuleBody
  vx: number; vz: number;             // knockback velocity
  timer: number;                      // time left in the current timed mode
  dazeLeft: number;                   // daze that continues after a knockback
  contactCooldown: number;            // 1.5 s after dealing damage
}
export const SKELETON_SPEED_FACTOR = 0.5;   // of WALK_SPEED
export const KNOCKBACK_DISTANCE = 1.5;      // m
export const KNOCKBACK_SECONDS = 0.2;
export const DAZE_SECONDS = 2;
export const COLLAPSE_RADIUS = 10;
export const BONE_PILE_SECONDS = 5;
export const REASSEMBLE_SECONDS = 1;        // at most 1 s animation
export const POST_REASSEMBLE_SAFE_SECONDS = 1;
export const CONTACT_COOLDOWN_SECONDS = 1.5;
export const COLLAPSE_SECONDS = 0.4;

export function hit(b: SkeletonBrain, fromX: number, fromZ: number): void;   // requirement 10.4, 10.5
export function collapse(b: SkeletonBrain): void;                            // requirement 10.8
export function step(b: SkeletonBrain, dt: number, playerX: number, playerZ: number, out: StepOut): void;
export function canDamage(b: SkeletonBrain): boolean;
export function isShootable(b: SkeletonBrain): boolean;
```

Transitions:

```mermaid
stateDiagram-v2
  [*] --> inactive
  inactive --> walking: spawn
  walking --> knockback: hit
  dazed --> knockback: hit (daze restarts)
  knockback --> dazed: after 0.2 s
  dazed --> walking: after 2 s
  walking --> collapsing: collapse
  knockback --> collapsing: collapse
  dazed --> collapsing: collapse
  recovering --> collapsing: collapse
  reassembling --> collapsing: collapse
  collapsing --> bonePile: after 0.4 s
  bonePile --> bonePile: collapse (timer restarts at 5 s)
  bonePile --> reassembling: after 5 s
  reassembling --> recovering: after 1 s
  recovering --> walking: after 1 s
  walking --> inactive: zoneCleared
  bonePile --> inactive: zoneCleared
```

- `hit` sets the knockback velocity to `KNOCKBACK_DISTANCE / KNOCKBACK_SECONDS` along the direction from the player to the skeleton, and `dazeLeft = DAZE_SECONDS`. Hitting a dazed skeleton does the same, which restarts the daze (requirement 10.5). Hitting in `bonePile`, `collapsing` or `reassembling` does nothing: `isShootable` is false in those modes, so shots pass through to whatever lies behind (requirement 10.9).
- `step` writes the wanted move into `out.moveX`, `out.moveZ` (walk toward the player at `0.5 * WALK_SPEED`, or the knockback push). The view applies it through `CapsuleBody`, which stops it at colliders (requirement 10.11), and writes the corrected position back into `x`, `z`.
- `canDamage` is true only in `walking` with `contactCooldown <= 0` (requirements 10.3, 10.6, 10.10). `knockback` counts as dazed for damage.
- No transition leads from any mode to `inactive` except `zoneCleared`, so the blaster never removes a skeleton (requirement 10.7).

#### 3.5 Enemy director (`enemyDirector.ts`, per frame, in place)

```ts
export interface EnemyDirector {
  cap: number;               // from ZONES[zone].skeletonCap, 0 in Relaxed_Mode
  spawnTimer: number;        // 8 s between spawns
  alive: number;             // walking + dazed + bone piles + reassembling (requirement 10.1)
}
export const SPAWN_INTERVAL_SECONDS = 8;
export function step(d: EnemyDirector, dt: number): boolean;   // true when one skeleton should spawn now
```

The first skeleton of a zone spawns after one interval. Spawn points come from the zone world (section 6). A spawn point closer than 12 m to the player or inside the camera view is skipped in favour of the next one, so skeletons never pop in on screen. When a zone's quota is met, `Game` calls `collapse` on every skeleton, waits the collapse time, then sets every brain to `inactive` before the transition fade or the "VICTORY!" banner (requirement 10.12).

SHOULD tier: `ENEMY_TABLE` (section 10.2) widens the director to several enemy kinds with a total cap of 4.

#### 3.6 Crypt routing (`crypt.ts`, event time)

```ts
export type StationId = 'orderDoor' | 'matchDoor' | 'numericAltar';
export const CRYPT_PATH: readonly StationId[] = ['orderDoor', 'matchDoor', 'numericAltar'];   // along the walk
export const STATION_TYPE: Readonly<Record<StationId, QuestionType>> = { orderDoor: 'order', matchDoor: 'match', numericAltar: 'numeric' };
export interface CryptState { readonly open: Readonly<Record<StationId, boolean>> }

export function routeQuestion(s: CryptState, type: QuestionType): StationId;
// closed station of the same type, else the first closed station along CRYPT_PATH (requirement 15.3)
export function applyResult(s: CryptState, station: StationId, correct: boolean): CryptState;   // open on correct
export function exitOpen(s: CryptState): boolean;   // at least 2 stations open (requirement 15.6)
```

`routeQuestion` is only called while `exitOpen` is false, so at least two stations are closed and a closed station always exists. The question keeps the mechanic of its own type (requirement 9.10): a `numeric` question routed to the order door shows a rune keypad at the order door.

#### 3.7 Boss (`boss.ts`)

```ts
export function phaseOf(p: RunProgress): 1 | 2 | 3 | 'defeated';   // Bell Tower: correctInZone + 1, 'defeated' at 3
export interface SeedVolley { windUp: number; pending: number; }   // per frame, in place
export const SEED_COUNT = 3;
export const SEED_SPEED = 3;          // m/s, at most
export const WIND_UP_SECONDS = 0.5;
export const SEED_SPREAD = 0.35;      // rad between seeds
export function startVolley(v: SeedVolley): void;
export function step(v: SeedVolley, dt: number): number;   // seeds to release this frame
```

Boss phases have no own counter. They are derived from `RunProgress`, so a boss phase is a Quota_Answer like any other, and the time of day rule needs no boss case. A wrong answer in the Bell Tower starts one volley and the phase stays (requirements 16.6, 16.7). Seeds fly straight at the player's position at release time (no homing), so they can be dodged by walking sideways.

#### 3.8 Explanation card lock (`explanationLock.ts`, real time)

```ts
export const DISMISS_LOCK_SECONDS = 1.5;
export interface CardLock { shown: boolean; elapsed: number; }
export function show(l: CardLock): void;                 // elapsed = 0
export function step(l: CardLock, realDt: number): void; // elapsed += realDt while shown
export function canDismiss(l: CardLock): boolean;        // shown and elapsed >= 1.5
export function tryDismiss(l: CardLock): boolean;        // true and hides when allowed; false and no change otherwise
```

`step` receives the real frame delta, never the scaled one (requirement 8.9). The "Press any key to continue" prompt appears when `canDismiss` first turns true (requirement 8.6).

#### 3.9 Time scale and blaster (`timeScale.ts`, `blaster.ts`)

```ts
export const EXPLANATION_SCALE = 0.2;
export function simScale(screen: ScreenName, mode: { relaxed: boolean; midnight: boolean }): number;

export const SHOT_INTERVAL_SECONDS = 0.3;
export interface BlasterState { cooldown: number; }
export function tryFire(b: BlasterState): boolean;    // true when cooldown <= 0, then cooldown = 0.3
export function step(b: BlasterState, realDt: number): void;
```

The blaster cooldown runs in real time, so the slow motion during a card does not slow the player's shots after it.

#### 3.10 Hitscan and target picking (`hitscan.ts`)

```ts
export const MAX_TARGETS = 32;
export const TargetKind = { Wisp: 1, Candle: 2, LeftSpirit: 3, RightSpirit: 4, Skeleton: 5, Boss: 6 } as const;
export interface TargetSet {                 // struct of arrays, allocated once
  count: number;
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  readonly radius: Float32Array;
  readonly kind: Uint8Array;
  readonly ref: Uint16Array;                 // index inside its owner (option index, candle index, pool slot)
  readonly screenX: Float32Array;            // written by the view after projection
  readonly onScreen: Uint8Array;
  readonly answerTarget: Uint8Array;         // 1 for wisps, candles and spirits (digit key targets)
}
export function createTargetSet(): TargetSet;
export function firstHit(set: TargetSet, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, wallDistance: number): number;
// index of the closest sphere hit with distance < wallDistance, or -1 (requirements 5.2, 5.3)
export function nthFromLeft(set: TargetSet, n: number): number;
// n is 1 based; counts answer targets that are on screen, sorted by screenX, no allocation (requirement 5.7, 9.9)
```

`nthFromLeft` uses a preallocated index buffer and an insertion sort over at most 16 entries, so it allocates nothing.

#### 3.11 Puzzle rules (`orderPuzzle.ts`, `matchPuzzle.ts`, `numericEntry.ts`)

```ts
// order: candles in pack item order, numbered 1..n from left to right
export interface OrderPuzzle { readonly size: number; readonly lit: readonly number[] }   // item indices in lighting order
export function shootCandle(p: OrderPuzzle, item: number): OrderPuzzle;
// unlit -> appended; the most recently lit -> removed (undo); any other lit -> no change
export function orderResponse(p: OrderPuzzle): readonly number[] | null;   // the list when all are lit (requirement 9.4)

// match: left spirits in pack order, right spirits shuffled with the app generator
export interface MatchPuzzle { readonly selectedLeft: number | null; readonly boundRight: readonly (number | null)[] }
export function shootLeft(p: MatchPuzzle, left: number): MatchPuzzle;     // bound left -> release (requirement 9.7), else select
export function shootRight(p: MatchPuzzle, right: number): MatchPuzzle;   // with a selected left -> bind (moves the right if bound elsewhere); bound right with none selected -> release
export function matchResponse(p: MatchPuzzle, pairs: readonly MatchPair[]): MatchResponse | null;   // { leftValue: rightValue } when every left is bound

// numeric: rune altar keypad
export const NUMERIC_MAX_LENGTH = 12;
export interface NumericEntry { readonly text: string; readonly submitted: string | null }   // submitted: what Enter sent, unchanged
export function createNumericEntry(): NumericEntry;                                          // { text: '', submitted: null }
export function isNumericChar(key: string): boolean;                                         // a digit, '/', '.' or ' '
export function typeKey(state: NumericEntry, key: string): NumericEntry;
// isNumericChar keys append (up to the max); 'Backspace' removes one; 'Enter' sets submitted = text unless the text is
// empty or spaces only; any other key is ignored. Any edit that changes text clears submitted. The same object is
// returned when nothing changes (full or empty keypad, ignored key, Enter on an empty or spaces only text, a second Enter).
export function numericResponse(state: NumericEntry): string | null;                         // submitted, exactly as typed
export function resetNumericEntry(state: NumericEntry): NumericEntry;                        // after a wrong answer (requirement 9.8)
```

The undo on the most recently lit candle is an approved design choice: a mis-aimed shot can be taken back the same way a chain can be released in the match puzzle. An undo is a puzzle edit, not an answer. `shootCandle` only changes `lit`; the response goes to the kit only when `orderResponse` returns a full list. So an undo never sends a kit `answer` event, never adds a log entry, never changes the score or streak, and never costs wax. Property 24 checks this.

The submitted text is passed to the kit unchanged, with no trimming, so `"1 1/2"` keeps its space and `" 1 "` is sent as typed (requirement 9.2). Enter on an empty or spaces only text does nothing, because such a text has no value for the kit to parse. Spaces can still be typed and removed with Backspace. Typing is a puzzle edit, not an answer: only `numericResponse` yields something for the kit.

#### 3.12 Dawn (`dawn.ts`, SHOULD, per frame for the blend)

```ts
export const TIME_OF_DAY_STEP = 0.1;
export const STEP_BLEND_SECONDS = 1;
export const FINAL_BLEND_SECONDS = 3;
export interface Dawn { from: number; to: number; elapsed: number; duration: number; value: number; lampsLit: number }  // lampsLit: bit mask of completed zones
export function resetDawn(d: Dawn): void;                     // all 0 (requirement 26.1, 26.8)
export function onQuotaAnswer(d: Dawn, quotaAnswers: number): void;  // to = 0.1 * quotaAnswers; duration 3 s when to reaches 1, else 1 s
export function onZoneComplete(d: Dawn, zoneIndex: number): void;    // set the zone bit
export function step(d: Dawn, realDt: number): void;          // value = from + (to - from) * smoothstep(elapsed / duration)
```

The target is always `0.1 * quotaAnswers`, not a running sum, so floating point errors never pile up. `value` is clamped to `0..1`. Wrong answers and candle outs never call `onQuotaAnswer`, so the value never moves back except through `resetDawn`.

#### 3.13 Screen flow, settings and subtitles

```ts
// screenFlow.ts
export type ScreenName = 'loading' | 'error' | 'title' | 'settings' | 'onboarding' | 'playing' | 'explanation'
  | 'paused' | 'confirmRestart' | 'zoneTransition' | 'victory' | 'results';
export interface ScreenState { readonly name: ScreenName; readonly resumeTo: 'playing' | 'explanation'; readonly returnTo: 'title' | 'paused' }
export type ScreenEvent = { type: 'packReady' } | { type: 'loadFailed' } | { type: 'retry' } | { type: 'play'; onboarding: boolean }
  | { type: 'onboardingDone' } | { type: 'wrongAnswer' } | { type: 'dismissCard' } | { type: 'pause' } | { type: 'resume' }
  | { type: 'openSettings' } | { type: 'closeSettings' } | { type: 'restartLevel' } | { type: 'cancelRestart' }
  | { type: 'confirmRestart' } | { type: 'quitToTitle' } | { type: 'zoneComplete' } | { type: 'transitionDone' }
  | { type: 'bossDefeated' } | { type: 'victoryDone' } | { type: 'playAgain' };
export function reduce(s: ScreenState, e: ScreenEvent): ScreenState;   // unknown pairs return s unchanged

// settings.ts
export interface Settings {
  readonly sensitivity: number;        // multiplier of LOOK_SENSITIVITY, 0.25 to 3, default 1
  readonly highContrast: boolean;      // default false
  readonly volume: number;             // 0 to 1, default 0.7 (SHOULD)
  readonly subtitles: boolean;         // default true (SHOULD switch)
  readonly relaxed: boolean;           // default false (SHOULD)
  readonly midnight: boolean;          // default false (COULD), never true together with relaxed
}
export const SETTINGS_KEY = 'hollowmere.settings.v1';
export const DEFAULT_SETTINGS: Settings;
export function parseSettings(raw: string | null): Settings;   // bad JSON or bad fields -> defaults for those fields
export function serializeSettings(s: Settings): string;
export function withSetting<K extends keyof Settings>(s: Settings, key: K, value: Settings[K]): Settings;  // clamps, keeps relaxed and midnight exclusive

// subtitles.ts (per frame timer, queue filled at event time)
export function subtitleSeconds(text: string): number;   // 2 + 0.05 * text.length (requirement 25.9)
export interface SubtitleQueue { readonly lines: string[]; head: number; count: number; left: number }   // ring buffer of 8
export function enqueue(q: SubtitleQueue, line: string): void;
export function step(q: SubtitleQueue, realDt: number): -1 | 0 | 1;  // 1 shows a new head line, -1 hides, 0 no change
```

The subtitle queue and bar are MUST, because the candle out line (requirement 11.8) needs them. Mortimer's other lines are SHOULD.

#### 3.14 Sign layout (`signLayout.ts`)

```ts
export const SIGN_MIN_TEXT_METERS = 0.19;   // 24 px at 6 m, 1080p, 70 degree vertical field of view
export function minTextHeightMeters(pixels: number, distance: number, fovDeg: number, screenHeight: number): number;
export function fitSign(text: string, measure: (text: string, sizePx: number) => number, maxLines: 2): SignLayout;
```

At 1080 px and a 70 degree vertical field of view, one meter at 6 m covers `1080 / (2 * 6 * tan 35°)` = 128.5 px, so 24 px needs 0.187 m of cap height. Signs use 0.19 m or more. Text that does not fit one line at that size wraps to two lines and the sign grows taller; text is never shrunk below the minimum (requirement 6.3). `measure` is injected, so tests run without a canvas.

### 4. Orchestration and input (`src/game/`)

#### `Game.ts`

Owns `SessionHost`, `RunProgress`, `CryptState`, the per frame rule structs (`Candle`, `CardLock`, `BlasterState`, `EnemyDirector`, skeleton brains, `SeedVolley`, `SubtitleQueue`, `Dawn`), the `ScreenState`, the `Settings`, and references to the views. It exposes event handlers (`onPlay`, `onFire`, `onDigit`, `onAbility`, `onCardDismiss`, `onPause`, `onResume`, `onRestartConfirmed`, `onPlayAgain`, `onQuitToTitle`) and `frame(realDt)`.

Key flows:

- **Start run** (Play, confirmed restart, Play again): new seed, `SessionHost.start(pack, seed, ZONES[0].types)`, `startRun()`, crypt state all closed, candle full, `resetDawn` (SHOULD), enemies inactive, wisps cleared, narrator generator `seedToState(seed)`, show Zone 1 and teleport to its spawn (requirements 4.6, 18.6).
- **Answer**: as in the answer flow diagram. After the kit result: `progress.applyAnswer`; in Zones 2 to 4 a wrong answer calls `candle.damage(c, 5, 'wrong', true)`; a correct answer collapses every skeleton whose distance to the player is at most `COLLAPSE_RADIUS` (requirements 7.5, 10.8); the crypt or boss state is updated; HUD numbers come from the new session state.
- **Correct burst then next question**: the burst lasts 0.6 s (sim time). Then `QuestionPresenter.present(session.current)` runs, or the zone completes (requirement 7.6).
- **Wrong**: `ExplanationCard.show(entry, question)`, `screenFlow wrongAnswer`, `cardLock.show`. In Zone 4, `boss.startVolley`. On dismiss, `candle.onCardDismissed` (which may start the relight), then `present(session.current)` (requirement 8.7).
- **Zone complete**: clear skeletons (collapse, then inactive), "Zone complete" banner for 0.8 s, fade out 0.5 s, swap world and teleport, `resetForZone(candle)`, fade in 0.5 s, `enterNextZone`, `present(session.current)`. Total fade time stays under 2 s (requirement 12.5).
- **Boss defeated**: clear skeletons, warden candy burst, "VICTORY!" banner, dawn final blend (SHOULD), and after 4 s `exitPointerLock` and the results screen (requirements 16.9, 16.10, 18.1).

#### `QuestionPresenter.ts`

Maps the current question to one mechanic view and one anchor, then forwards hits to the matching puzzle rule.

```ts
export type Mechanic = 'wisps' | 'runeAltar' | 'candleRow' | 'spiritChains';
export const MECHANIC_FOR: Readonly<Record<QuestionType, Mechanic>> = {
  multipleChoice: 'wisps', numeric: 'runeAltar', order: 'candleRow', match: 'spiritChains',
};
export class QuestionPresenter {
  present(current: CurrentQuestion, anchor: PresentAnchor): void;   // hides the previous mechanic, shows the new one
  onHit(kind: number, ref: number): AnswerResponse | null;          // a full response when the puzzle is complete
  onKey(code: string, key: string): AnswerResponse | null;          // rune altar typing
  resetPuzzle(): void;                                              // after a wrong answer (requirement 9.8)
}
```

The anchor comes from the zone world: the wisp area for `wisps`, the zone's station anchor for the other three, the routed crypt station in the Crypt (section 3.6), and the space in front of the Pumpkin_Warden in the Bell Tower (requirement 16.3). This is the whole of the fallback placement rule (requirement 9.10): every zone has one anchor per mechanic, so any question type can appear anywhere.

It also sets the world parchment text and the HUD Question_Scroll text with `textContent`, and the "Rematch" tag when `current.comeback` is true (requirements 6.5, 7.7).

Right spirit order, wisp positions and drift phases use an app generator seeded from the run seed (`randomInt` from the kit with its own state), so the session generator is never touched.

#### `InputRouter.ts`

One listener set on `window` and the canvas for `keydown`, `mousedown`, `contextmenu`, `blur` and `visibilitychange`. Every event goes to the handler of the current screen only.

| Screen | Input | Action |
|---|---|---|
| `playing` | Left mouse button, Space | `onFire` (Space goes to the keypad instead while a numeric question is current) |
| `playing` | Digit1 to Digit8 | `onDigit(n)`, the Nth answer target from the left (wisps, candles, spirits); while a numeric question is current, digits type on the keypad |
| `playing` | `/`, `.`, Backspace, Enter | Keypad, while a numeric question is current |
| `playing` | Arrow keys (held) | Turn 90 degrees per second (requirement 5.6) |
| `playing` | Q, E, R | Abilities (SHOULD) |
| `playing`, `explanation` | Escape without pointer lock, window blur, tab hidden | `pause` |
| `explanation` | Any key or mouse button | `cardLock.tryDismiss`. The event is consumed with `preventDefault` and not passed on, whether or not the dismiss was allowed (requirement 8.5, 8.8) |
| Menus | Tab, Shift+Tab, Enter, Space | Native button focus and activation (requirement 4.8) |

`pointerlockchange` with the lock lost while the screen is `playing` or `explanation` sends `pause` (requirement 4.4). WASD keeps going through `PlayerInput`. After a card dismissal by click, the `mousedown` that dismissed was consumed, and firing needs a new `mousedown`, so the dismissal never fires (requirement 8.8). A key held through the dismissal does not auto repeat into a shot because `onFire` ignores `event.repeat`.

#### Changes to existing player classes

- `PlayerController` gains `setWorld(options: PlayerOptions)` (swaps `bvh`, `bounds` and `groundHeight`, then calls `collide`), `setTurnInput(yaw: number, pitch: number)` (each -1, 0 or +1) and `TURN_RATE = Math.PI / 2` applied in `update`. Its capsule code moves into `entities/CapsuleBody.ts` (same algorithm, radius as a parameter); `PlayerController` delegates to it. The existing `PlayerController.test.ts` runs unchanged as the guard for this extraction.
- `PlayerInput` gains arrow key handling that calls `setTurnInput`, and a `requestLock(): Promise<boolean>` used by Play and Resume. Its click to lock stays for the canvas.

#### `Narrator.ts`

Holds the narrator generator state (`seedToState(seed)`, requirement 25.10) and turns kit lines into subtitle queue entries: `say(category)`, `sayWrong(explanation, distractorReason)`. In the MUST tier it is used only for `candleOut`. In the SHOULD tier it covers every trigger of requirement 25.

### 5. Mechanics and their views (`src/entities/`)

#### 5.1 Lantern Blaster (requirement 5)

- **Model module** (`entities/models/blasterModel.ts`): the only file that knows how the blaster looks. It exports `buildBlasterModel(materials): BlasterModel` with `{ root: Object3D; muzzle: Object3D; chambers: readonly Mesh[]; hull: Mesh }`. `Blaster.ts` positions the model, drives recoil and the chamber glow through these named parts, and never reads the model's internals. A Blender model can replace the module later by returning the same shape (see "Replaceable models" below).
- **Viewmodel** (`Blaster.ts`): the current model is built in code from low poly cylinders and boxes. The body and chambers use the shared toon material with palette colors (pumpkin and candle for brass, night-navy for the dark wood, emissive pumpkin glass chambers above the bloom threshold). The cartoon hand is a code made mitten shape in bone. One merged mesh plus one inverted hull mesh (back faces, scaled along normals, flat ink color). It sits in its own small scene drawn by a new viewmodel pass (see below), so it never clips into walls and gets no screen space edge lines. Recoil: 0.12 s kick back and up with an ease out, driven by preallocated numbers.
- **Renderer change**: `RendererOptions.viewmodel?: Scene`. When set, `Renderer` adds one `RenderPass` after the overlay pass with `clearPass` set to clear depth only and the scene background ignored. This adds 2 draw calls.
- **Crosshair**: a CSS element in the HUD at the screen center, shown while the screen is `playing` (requirement 5.1). The hit marker (SHOULD) is a sibling element.
- **Shot**: `blaster.tryFire`; the camera forward ray goes into `MeshBVH.raycastFirst` on the zone's collider BVH for the wall distance (or `Infinity`), then `hitscan.firstHit` over the `TargetSet` (requirements 5.2, 5.3, 5.4). Digit keys call `nthFromLeft` and treat the result as hit, and the shot tracer is drawn toward that target.
- `ASSETS.md` gets a Self made row for the viewmodel and hand (requirement 5.8).

#### 5.2 Answer Wisps (requirement 6)

- `Wisps.ts` owns one `InstancedMesh` for wisp bodies (capacity 16: 5 answer wisps, the red split wisps and up to 8 match spirits, which reuse the same body with a different instance color) and one `InstancedMesh` for signs (capacity 8).
- Bodies: a low poly blob with a simple face, slime color, emissive above the bloom threshold. Per instance color through `instanceColor` (slime, blood-candy for split wisps, mist tint for spirits).
- Signs: one shared `CanvasTexture` atlas of 2048 x 1024 with 8 slots of 512 x 256 (2 x 4 grid). Each sign instance reads its slot through a per instance `InstancedBufferAttribute` holding a UV offset and a scale, set in `onBeforeCompile` of a small sign material (a toon tinted unlit quad, so it reads at night). The atlas is redrawn only when a question is presented, by `drawSign(slot, text, marker, highContrast)`. This is the pooled sign texture of requirement 6.6: no texture is created after start up.
- Sign content: option text from `fitSign`, the shape marker from `answerMarker(optionIndex)` drawn as a filled circle, square, triangle or diamond at the left (requirement 6.2). Default style: parchment bone background, ink text, 6 px ink border. High contrast: bone background, ink text, 14 px ink border and a thicker marker outline (requirement 6.4, border at least twice the default).
- Motion: each wisp bobs and drifts inside the zone's wisp area with a Lissajous path from its seeded phase, at most `ZONES[zone].wispMaxSpeed` (0.5 m/s in Zone 1, requirement 13.3). Signs always face the camera around the Y axis.
- Lifetime: wisps of the current question stay until one is shot (requirement 6.7). There is no timer that removes them.
- Draw calls: 2 meshes regardless of the number of wisps, times the passes they are in (section 9). Going from 1 to 5 wisps adds 0 draw calls (requirement 6.6, 19.6).

#### 5.3 Correct burst and wrong split (requirements 7 and 8)

- **Correct**: the shot wisp scales up and fades over 0.3 s, `Vfx.burst(position, 'candy')` emits 24 candy pieces and a light flash sprite, and the other wisps fade out over 0.3 s (requirement 7.2).
- **Wrong**: the shot wisp turns blood-candy over 0.1 s, then two smaller red wisps with no sign take two body slots and drift apart and away from the player for 1.5 s while fading (requirement 8.1). The other wisps stay until the next question is presented.

#### 5.4 Explanation card (requirement 8)

`ui/ExplanationCard.ts`: a DOM element in the HUD root, so it is outside the WebGL scene and outside the simulation time scale (requirement 8.9). Content, all set with `textContent`:

1. A heading, for example "Not quite".
2. The kit feedback from the log entry (`entry.feedback`). For a wrong multiple choice answer with a reason, this is the distractor reason.
3. The question explanation, shown only when it differs from the feedback, so the same text is never shown twice.
4. "Right answer: " plus `correctAnswerText(question)` from `ui/answerText.ts`: the option text for `multipleChoice`, the answer for `numeric`, the items in `correctOrder` joined with ", then " for `order`, and "left = right" pairs for `match` (requirement 8.3).
5. The prompt "Press any key to continue", hidden until the lock ends (requirement 8.6).

The card is shown for every wrong answer of every type (requirement 8.10). In the SHOULD tier, Mortimer's roast from `wrongAnswerLines` goes into the subtitle bar in the order of its `sequence`, and the card keeps the teaching text.

#### 5.5 Rune altar, numeric (requirement 9.1, 9.2)

`RuneAltar.ts`: in the Crypt the altar is part of the layout and the entity adds a stone keypad face with 14 rune keys (`0` to `9`, `/`, `.`, `space`, `enter`) drawn on one canvas texture, and a slate display plane that shows `NumericEntry.text`. In other zones a small portable altar is placed at the zone's station anchor. Keys light up when typed. Typing works while the numeric question is current. Enter on an empty or spaces only text does nothing. On a wrong answer the view calls `resetNumericEntry` (requirement 9.8).

#### 5.6 Candle row, order (requirement 9.3, 9.4)

`OrderCandles.ts`: up to 8 candles in a row on a stone shelf, one instanced mesh for wax bodies, one for flames (flames only for lit candles, by instance scale 0), plus number and item text on small parchment tags from a second sign atlas (8 slots). Candles are answer targets (`TargetKind.Candle`, `ref` = item index), so digit keys 1 to 8 work (requirement 9.9). When all are lit, `orderResponse` goes to the kit. A wrong answer blows them all out with a smoke puff.

#### 5.7 Spirit chains, match (requirement 9.5 to 9.7)

`MatchSpirits.ts`: left spirits in a row on the left, right spirits in a row on the right, both as instances of the wisp body mesh with a small label sign each (from the shared sign atlas, which has room because no multiple choice wisps are shown at the same time). A selected left spirit pulses. A binding draws a chain as an instanced row of link boxes between the two spirits (one `InstancedMesh` of 64 links). Digit keys count all spirits left to right on screen.

#### 5.8 Skeletons (requirement 10)

- `SkeletonPool.ts` creates `MAX_SKELETONS = 3` actors at load time (4 in the SHOULD tier) from `AssetLoader.instantiate('skeleton')`, toonified with the same code path as `EnemyPreview` (character materials, glowing eyes, padded bounds). `EnemyPreview` stays for the look test file and its tests; its helpers `findIdleClip` and the toonify setup move into a shared `characterModel.ts` used by both, and `findIdleClip` is generalised to `findClip(clips, preferred, pattern)`.
- At load, the skinned parts of one actor are merged into one `SkinnedMesh` when they share the skeleton and the toon material (`BufferGeometryUtils.mergeGeometries`). If the parts cannot be merged, they stay separate and the draw call table uses the higher number.
- Animations from `anim_movement` (`Walking_A`) and `anim_general` (`Hit_A` for the knockback, `Death_A` for the collapse, `Spawn_Ground` for the reassembly, falling back to the death clip reversed if `Spawn_Ground` is missing). Clip names are verified in the task and stored as constants.
- A bone pile is the actor in the final collapsed pose plus a small heap of code made bone pieces in one shared `InstancedMesh` (6 pieces per pile, capacity 24). Puffy smoke on collapse and on reassembly comes from `Vfx`.
- Daze stars: 3 flat star sprites per dazed actor, circling above the head, from one shared `InstancedMesh` (capacity 12) in the overlay scene.
- Movement: the brain's wanted move goes through each actor's `CapsuleBody` (radius 0.3) against the zone BVH and the walk bounds, during walking and during knockback (requirement 10.11).
- Contact: when the horizontal distance between player and skeleton is below the sum of radii plus 0.15 m and `canDamage` is true, `candle.damage(c, 10, 'contact', false)` and the brain's contact cooldown starts (requirement 10.3).
- Shootable: walking, knockback, dazed and recovering skeletons write a sphere at chest height into the `TargetSet`. Bone piles and collapsing or reassembling skeletons write nothing (requirement 10.9).
- The pool never allocates after load: activating a skeleton sets its brain, position and animation weights (requirement 10.13).

#### 5.9 Pumpkin Warden and seeds (requirement 16)

- **Model module** (`entities/models/pumpkinWardenModel.ts`): exports `buildPumpkinWardenModel(assets, materials): PumpkinWardenModel` with `{ root: Object3D; head: Object3D; scrollHand: Object3D; shellMaterial: Material; hulls: readonly Mesh[]; clips: { idle: string; windUp: string; burst: string } }`. `PumpkinWarden.ts` attaches the scroll to `scrollHand`, draws cracks into `shellMaterial` and plays the named clips. Game logic and `rules/boss.ts` never see the model.
- `PumpkinWarden.ts` uses a model currently composed in code from existing models: the `skeleton_warrior` body scaled to about 2.4 m and a large `pumpkin_jack` head, plus a parchment scroll in its hand. The scroll is a canvas texture plane that shows the current prompt (requirement 16.1). It stands at the top of the Bell Tower stair landing, facing the player area.
- Shell cracks: 3 crack stages as ink line decals drawn into a small canvas texture used as an extra map on a copy of the pumpkin material, and shell shards burst with `Vfx` on each crack (requirement 16.5). Inverted hull outline on body and head (requirement 16.11).
- The boss is a shootable target for feedback only. Shooting him does nothing to the phases: only correct answers break a phase.
- The boss health bar is a HUD element with 3 segments (requirement 16.4).
- `Seeds.ts`: one instanced mesh of 12 seeds. A volley releases 3 seeds 0.35 rad apart at 3 m/s after the 0.5 s wind up (the warden leans back). Each seed is a sphere of 0.15 m tested against the player capsule. A hit calls `candle.damage(c, 5, 'seed', false)` (requirement 16.8). Seeds expire after 6 s or on hitting a collider.
- `ASSETS.md` gets a Self made row "Pumpkin Warden (composed in code from KayKit Skeleton_Warrior and pumpkin_orange_jackolantern)".

#### 5.10 World parchment (`WorldScroll.ts`)

A floating parchment plane above the street with the current prompt drawn on a 1024 x 512 canvas texture (redrawn when the question changes), placed at each zone's scroll anchor (requirement 6.5).

#### 5.11 VFX (`Vfx.ts`)

One pool of instanced flat sprites in the overlay scene (no ink edge pass on particles, like `Embers`): candy pieces, puffy smoke flipbook frames with an ink rim baked in the sprite texture, flat flames, light flashes and bone bits. Capacity 256, fixed. Emitting writes into free slots; nothing is created per frame.

### 6. Zones and worlds (requirement 12 to 16)

#### 6.1 Zone worlds (`src/level/zoneWorlds.ts`, `src/game/ZoneWorlds.ts`)

```ts
export interface ZoneWorldDef {
  readonly zone: ZoneId;
  readonly layout: readonly LayoutEntry[];
  readonly layoutBounds: LayoutBounds;
  readonly walkBounds: WalkBounds;
  readonly groundHeight: (x: number, z: number) => number;
  readonly cobbles?: CobbleStreet;
  readonly spawn: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly wispArea: { readonly x: number; readonly z: number; readonly halfWidth: number; readonly halfDepth: number; readonly y: number };
  readonly stationAnchors: Readonly<Record<'runeAltar' | 'candleRow' | 'spiritChains', Vec3>>;
  readonly cryptStations?: Readonly<Record<StationId, { anchor: Vec3; door: Vec3 }>>;
  readonly bossAnchor?: Vec3;
  readonly scrollAnchor: Vec3;
  readonly skeletonSpawns: readonly Vec3[];
  readonly streetLamps: readonly Vec3[];        // SHOULD (requirement 26.10)
}
export const ZONE_WORLDS: Readonly<Record<ZoneId, ZoneWorldDef>>;
```

`ZoneWorlds.build(zone)` runs `parseLayout(def.layout, def.layoutBounds)`, `buildLevel(entries, assets, { cobbles })` and `buildColliders(entries)`, and caches the result `{ def, level, colliders, lanternLights, embers }`. Every layout passes `parseLayout`, and each zone layout gets a test that runs `findEmptyFloor` over its walkable floor (no empty 4 x 4 m area, art-style composition rule) and checks light pool spacing.

Activating a zone: remove the old level root, embers and lantern lights from the scenes, add the new ones, `player.setWorld(...)`, `player.teleport(spawn)`, `setLightPools(level.lightAnchors, 0, DEFAULT_LIGHT_POOLS, level.glowPools)`, `shadowArea.copy(level.bounds)` and `timeOfDay.refresh()` (new method that re-applies the current value). Built worlds are kept, so "Restart level" and "Play again" reuse them.

Loading order:

1. In parallel: pack load, Market Street build (title backdrop) and Graveyard Gate build. The title appears when all three are ready.
2. Right after the title is shown: Crypt and Bell Tower build in the background, one at a time, through `requestIdleCallback` where available, else `setTimeout`.
3. At a zone transition, if the next world is not ready yet, the fade holds on black with a small candle loader until it is. With the background builds this wait is normally zero, which keeps requirement 12.7 (3 seconds) safe.

#### 6.2 The four zones

| Zone | Layout file | Content | Anchors |
|---|---|---|---|
| Graveyard Gate | `graveyard.layout.ts` (new) | The graveyard from `street.layout.ts` (its `graveyardEntries` and `fenceRun` helpers are exported and reused), widened into a fenced yard with the iron gate, bare trees (Kenney Graveyard Kit trunk and crooked pine models, new registry keys), gravestones and candle clusters, Mortimer's radio on a grave. Concept: `zone1-graveyard.jpg` | Wisp area just inside the gate, stations in front of the gate |
| Market Street | `STREET_LAYOUT` (existing, unchanged) | The look test street, with market stalls and crates added as props only if the empty floor test needs them | Wisp area mid street, stations along the right curb, scroll anchor over the street, skeleton spawns at both street ends |
| The Crypt | `crypt.layout.ts` (new) | A vaulted stone hall with the order door, the match door and the numeric altar along one path, candle clusters every 8 to 12 m, coffins and debris. Models from the Kenney Graveyard Kit (crypt walls, pillars, altar and stone wall models, new registry keys) and code made door slabs. Concept: `zone3-crypt.jpg` | `cryptStations` for the three stations; the exit door at the end |
| Bell Tower | `belltower.layout.ts` (new) | A moonlit tower top: stone arches from building modules, two or three bells built in code (lathe geometry, toon material in stone-blue and pumpkin trim), the warden's landing. Concept: `zone4-boss.jpg` | `bossAnchor`, stations in front of the warden, skeleton spawns at the stair heads |

New models go through the existing pipeline: unzipped in `asset-packs/`, added to `kitRegistry.ts`, converted with `npm run assets:optimize --workspace apps/hollowmere`, measured with `npm run assets:measure --workspace apps/hollowmere`, and listed in `ASSETS.md`. The exact Kenney file names are confirmed in the task that adds each layout.

Zone visuals are checked against their concept images with palette colors only. Brown timber and purple in the concept images map to the palette rules of `art-style.md`.

### 7. HUD rework (requirement 17)

`Hud` keeps its root element, its palette CSS variables and `setVisible`. The changes:

- `HudState` loses `ammo`, and `hudMarkup.ts` loses the ammo readout (requirement 17.2). `hud.test.ts` is updated to assert the ammo markup is gone.
- `renderHudMarkup` builds the static skeleton once, with stable `data-hud` hooks. The constructor queries the hooks once and keeps element references.
- New change only setters, each comparing with a cached previous value and returning early when equal:

```ts
setOrders(title: string, goal: string, done: number, quota: number, hints: readonly string[]): void;  // "2 of 3", hints in Zone 1
setQuestion(prompt: string, rematch: boolean): void;    // textContent; the scroll is role="status" aria-live="polite" (requirement 17.9)
setWax(wax: number): void;                              // bar width from waxPercent, label from healthLabel (requirement 17.6)
setStreak(streak: number): void;                        // count text and fill; marker at STREAK_BONUS_FROM
setScore(score: number): void;
setBoss(segmentsLeft: number | null): void;             // null hides the bar
setCrosshair(visible: boolean): void;
setSubtitle(text: string | null): void;
setAbilities(model: AbilityHudModel | null): void;      // SHOULD
```

- `Hud.render` and `MOCK_HUD_STATE` stay for the look test only until the game HUD replaces them, then the mock is removed.
- Numbers are converted to strings only when they change, so the per frame HUD sync allocates nothing (requirement 17.7, 19.4).
- The streak fill is `min(streak, STREAK_FILL_MAX) / STREAK_FILL_MAX` with `STREAK_FILL_MAX = 10`; the marker sits at `STREAK_BONUS_FROM / STREAK_FILL_MAX` (requirement 17.4). This is pure in `hudModel.ts`.
- Layout is unchanged from the mockup: orders top left, scroll top center, candle bottom left, streak bottom center, score bottom right, and a subtitle band above the bottom center (requirements 17.1, 17.8). Fonts: Special Elite for orders, Barlow Condensed 800 for numbers. `index.html` adds Creepster to the Google Fonts link for the title logo and banners, and its body background changes from `#1e1430` (not a palette color) to ink-night.
- Zone 1 orders show the control hints "WASD to walk", "Mouse or arrow keys to aim", "Click or Space to shoot the right ghost" from the first frame of play (requirement 13.5). Midnight_Mode hides them (COULD).

### 8. Screens and menus (requirements 3, 4, 18)

All screens live in `src/ui/screens/`, are plain DOM built with `createElement` and `textContent`, share `screens.css` (parchment panels, wooden plank buttons, ink outlines, palette variables), and use real `<button>` elements with a visible `:focus-visible` outline (requirement 4.8). When a screen opens, focus moves to its first button.

| Screen | Content | Notes |
|---|---|---|
| Loading | Candle loader and "Summoning the town..." | Shown until pack and first two worlds are ready |
| Error | "The spirits could not read this lesson.", the list of messages, "Play the demo" and, for asset errors, "Try again" | Requirement 3.5. Messages via `textContent` |
| Title | "HAUNTED HOMEWORK" logo in Creepster, the parchment tag "Tonight in Hollowmere: " plus the pack title, "Play" and "Settings" plank buttons, styled after `title.jpg` | Requirement 4.1. The camera flies along a fixed spline through Market Street (requirement 4.2) |
| Settings | Mouse sensitivity slider (0.25x to 3x), "High contrast answer signs" switch; SHOULD adds volume, subtitles and "Relaxed mode"; COULD adds "Midnight mode" and "Clear leaderboard"; "Back" | Saved on every change through `serializeSettings` to `localStorage` (requirement 4.7). Sensitivity applies with `PlayerInput.setSensitivity(LOOK_SENSITIVITY * value)` |
| Pause | "Resume", "Restart level", "Settings", "Quit to title" | Requirement 4.4 |
| Confirm restart | "Start the level again? This run will not be in the report.", "Restart" and "Keep playing" | Requirement 4.5, 4.6 |
| Zone banner | "Zone complete" then the next zone name | Requirement 12.5 |
| Victory banner | "VICTORY!" for 4 s | Requirement 16.9, 16.10 |
| Results | Parchment with score, accuracy (`accuracyPercent`), longest streak, 1 to 3 stars (`starsFor`), every skill with "Mastered", "Practising" or "Needs help", the weakest skills with their tips, and the buttons "Play again", "Share report" and, only when `Seance_Available`, "Try Séance Tutor" | Requirement 18. Built from `buildReport(session)` over the whole log |

Results details:

- The status labels map the kit `SkillStatus` values `'mastered'`, `'practising'` and `'needs help'` to the display strings above.
- "Share report": `navigator.clipboard.writeText(reportToText(report))`, then "Report copied". If `navigator.clipboard` is missing or the promise rejects, a read only, pre-selected `<textarea>` with the text appears (requirements 18.7, 18.8).
- `Seance_Available`: `const SEANCE_URL = import.meta.env.VITE_SEANCE_URL ?? ''`. When empty, the button element is never created (requirement 18.10). When set, the button navigates to `new URL(SEANCE_URL)` with `?pack=<packId>` for a remote pack and no parameter for the showcase pack (requirement 18.9). `src/vite-env.d.ts` declares `VITE_SEANCE_URL` and `VITE_API_BASE` on `ImportMetaEnv`.

Pointer lock: "Play" and "Resume" call `PlayerInput.requestLock()`. Leaving to results calls `document.exitPointerLock()`.

### 9. Debug tools, dev only (requirement 20)

#### 9.1 One guarded entry point

All debug code moves behind one module, `src/debug/devTools.ts`, which is the only importer of `ui/Debug.ts` and `ui/debug.css`:

```ts
// main.ts
let dev: DevTools | null = null;
if (import.meta.env.DEV) {
  const { installDevTools } = await import('./debug/devTools');
  dev = installDevTools({ renderer, hud, player, camera, timeOfDay, game });
}
// in the frame loop: dev?.endFrame(realDt);
```

`DevTools` is a type only import (`import type`), which TypeScript erases. In a production build Vite replaces `import.meta.env.DEV` with `false`, the minifier drops the branch, and the dynamic import is never emitted, so `Debug`, `debug.css` and every helper vanish from the output (requirement 20.3).

`installDevTools` provides:

| Tool | Behaviour | Source today |
|---|---|---|
| T and Shift+T | Scrub `timeOfDay` at `TIME_OF_DAY_SCRUB_RATE`, pausing the dawn blend while held | Moved out of `main.ts` |
| F3 | Overlay with fps and draw calls | `Debug` |
| P | Screenshot mode | `Debug` |
| `?cam=x,y,z,yaw,pitch` | Free camera for look review | Moved out of `main.ts`; the bootstrap asks `dev.freeCamera` |
| `window.__player` | The `PlayerController`, for Playwright (requirement 20.2) | New |
| `?seed=<n>` | Fixed run seed | New |
| `?zone=<1-4>` | Start in a zone with the earlier quotas counted (skip zone helper) | New, follows requirement 20.7 |
| `?screen=title,results` | Jump to a screen for screenshots (results use a scripted answer list) | New |
| `?stress=1` | Spawn the zone's maximum wisps and enemies for perf captures | New |
| `?perf=1` and `window.__perf` | Rolling fps and draw call statistics for the perf script | New |

New debug DOM elements use the class prefix `hlk-debug`, so the bundle check can find them.

#### 9.2 Production bundle check

`apps/hollowmere/scripts/check-prod-bundle.mjs`, run with `npm run check:prod --workspace apps/hollowmere`:

1. Calls Vite's JS API `build({ root, mode: 'production', build: { outDir: <temp dir>, emptyOutDir: true } })`.
2. Reads every emitted `.js` and `.css` file and searches for the markers `__player`, `__game`, `debug-overlay`, `hlk-debug`, `__perf` and `playwright`.
3. Prints each marker with its file and exits with code 1 when any marker is found (requirement 20.5).

The runtime part (requirement 20.6) runs `vite preview` on the temp output and opens it in Chrome, then checks that `typeof window.__player === 'undefined'`, presses F3 and checks that no `#debug-overlay` element exists. It uses `playwright-core`, a dev dependency of `apps/hollowmere`, launched with `channel: 'chrome'` so it drives the installed Chrome and downloads no browser.

`playwright-core` is dev only. It is imported only from files in `apps/hollowmere/scripts/` (`check-prod-bundle.mjs`, `perf.mjs`, `shot.mjs`), never from `src/`. The structure test `src/kitBoundary.test.ts` also fails when any file in `src/` imports `playwright` or `playwright-core`, and the bundle check adds the marker `playwright` to its scan, so no Playwright code can reach `dist`.

### 10. SHOULD tier (requirements 22 to 28)

#### 10.1 Streak abilities on Q, E and R (requirement 22)

`rules/abilities.ts`:

```ts
export const ABILITIES = [
  { key: 'KeyQ', name: 'Lantern Flash', icon: 'flash', unlockStreak: 3 },
  { key: 'KeyE', name: 'Candy Bomb', icon: 'candy', unlockStreak: 5 },
  { key: 'KeyR', name: 'Wax Shield', icon: 'shield', unlockStreak: 7 },
] as const;
export const ABILITY_COOLDOWN_SECONDS = 20;
export interface AbilityTimers { cooldown: Float32Array; shieldLeft: number }
export function isAvailable(i: number, streak: number, t: AbilityTimers): boolean;
export function use(i: number, streak: number, t: AbilityTimers): boolean;   // starts the cooldown when available
export function step(t: AbilityTimers, simDt: number): void;
export function hudModel(streak: number, t: AbilityTimers): readonly AbilityHud[];   // locked with unlock streak, cooling, ready
```

- The streak comes from `SessionHost.state.streak`. Abilities never call the session (requirement 22.7).
- Lantern Flash: every enemy is dazed for 3 s without a knockback, through a new `daze(b, seconds)` entry in `skeletonBrain` (requirement 22.4).
- Candy Bomb: every skeleton within 8 m gets `collapse`; every bat within 8 m bursts into candy and goes back to the director's respawn queue (requirement 22.5, 23.9).
- Wax Shield: `AbilityTimers.shieldLeft = 8`. While it is above 0, `Game` does not pass contact and seed damage to `candle.damage`. Wrong answer wax still goes through (requirement 22.6).
- The HUD ability row reuses the existing ability icons and `HudAbility.cooling` and adds a `locked` flag with the unlock number. The row is hidden in Relaxed_Mode (requirements 22.8, 22.9, 27.6).

#### 10.2 Enemy variety (requirement 23)

```ts
export type EnemyKind = 'minion' | 'warrior' | 'bat';
export const ENEMY_TABLE: Readonly<Record<ZoneId, Readonly<Partial<Record<EnemyKind, number>>>>> = {
  graveyardGate: {},
  marketStreet: { minion: 3, bat: 1 },
  crypt: { minion: 1, warrior: 1, bat: 1 },
  bellTower: { minion: 1, warrior: 1, bat: 2 },
};
export const MAX_ENEMIES = 4;
```

Each zone keeps its Skeleton_Cap for the skeleton kinds (minion plus warrior: 3, 2, 2) and the total stays at 4 or less, which a test asserts. The warrior uses the `skeleton_warrior` model at 70 percent of `WALK_SPEED` and the same brain. The bat is a code made low poly bat (two flapping wing quads and a round body, ink outlined, stone-blue with slime eyes) in one instanced mesh, on a swooping sine path at head height. Its look lives only in `entities/models/batModel.ts`, which exports `buildBatModel(materials): BatModel` with `{ geometry: BufferGeometry; material: Material; wingFlapAttribute: string }`, so `Bats.ts` instances it without knowing how it was made. A blaster hit gives a bat the knockback and a 2 s daze; a correct answer dazes every bat for 3 s; contact costs 10 wax with the 1.5 s recovery (requirements 23.3, 23.7, 23.8). Silhouettes and tone are checked in one screenshot with all three kinds (requirements 23.10, 23.12).

#### 10.3 Game feel (requirement 24)

- Hit flash: the target's instance color goes to white for 0.1 s. Hit marker: a CSS cross at the crosshair for 0.15 s (requirement 24.1).
- Screen shake: a separate shake offset added to the camera after `PlayerController.update` writes the pose, decayed over 0.2 s, at most 0.03 rad, never written into `yaw` or `pitch` (requirement 24.2). Skipped when `matchMedia('(prefers-reduced-motion: reduce)').matches` or Relaxed_Mode is on, read at event time (requirement 24.3).
- Audio: `src/audio/AudioBus.ts` wraps Howler.js (`howler` added to `apps/hollowmere` dependencies). One audio sprite file for the short effects and one looped ambient track, both CC0 or self made, listed in `ASSETS.md` (requirement 24.9). Sounds load after the title is interactive, so they do not count toward the first load. `AudioBus.unlock()` runs on the first user gesture (the Play click), and nothing plays before it (requirement 24.6). Volume from settings, default 0.7 (requirement 24.7).
- Visual cue for every information sound: correct and wrong have the burst and card, wax loss has the candle bar flash, relight has the dim, zone complete has the banner, boss crack has the shell crack, daze has the stars (requirement 24.8).

#### 10.4 Mortimer and subtitles (requirement 25)

`Narrator` calls `pickLine` for `correct`, `streak` (when `streak` reaches a multiple of 3), `comeback` (when `current.comeback`), `boss` (Zone 4 start and each phase change), `finish` (results), and `wrongAnswerLines` for wrong answers, whose `sequence` is queued in order (requirements 25.1 to 25.6). The subtitle bar shows one line at a time for `subtitleSeconds(text)` (requirement 25.9). A radio icon at the bottom left pulses while a line shows (requirement 25.14).

Voice policy (requirements 25.11 to 25.13):

- No TTS service is chosen yet. Until one with a public use license is logged in `ASSETS.md`, `AudioBus` plays a short CC0 or self made radio crackle with each subtitle.
- If a Licensed_Voice is added later, voice files are generated offline for the fixed kit narrator lines only and shipped as audio files keyed by a hash of the line text. Pack text (explanations, distractor reasons) is never voiced, because those lines are not known at build time.

#### 10.5 Dawn progression and street lamps (requirement 26)

- `Game` calls `dawn.onQuotaAnswer(d, progress.quotaAnswers)` after every `counted`, `zoneComplete` or `levelComplete` outcome, and `dawn.step` feeds `timeOfDay.set(d.value)` every frame. At zone start the value already equals the zone start value, because the previous zone's last Quota_Answer moved it there (requirement 26.5).
- Until this lands, `Game` never calls `timeOfDay.set` and the look test behaviour stays: night, and the dev T scrub only (MUST tier works without it).
- `StreetLamps.ts`: the `lamp_post` model instanced per zone from `ZoneWorldDef.streetLamps` (Market Street: one every 12 m or less along the walk, requirement 26.10), with a per instance `lit` attribute (0 to 1) that blends the glass emissive. `onZoneComplete` blends that zone's lamps to lit over 1 s, and their positions join the light pool anchors through `setLightPools` once lit (requirements 26.11, 26.13). Victory lights every Bell Tower lamp and window glow (requirement 26.12).
- Wall lanterns, window candles and jack o' lanterns are not touched (requirement 26.9).

#### 10.6 Relaxed mode (requirement 27)

A settings flag read by the rules: `ZONES[z].skeletonCap` becomes 0, seeds are not started, wrong answer wax becomes 0 and the candle stays at `MAX_WAX`, `simScale('explanation')` returns 1, the ability row hides. The card and its lock stay. Switching it on mid zone sets every enemy brain to `inactive` at once (requirement 27.7). Session scoring is untouched because the session never sees the flag (requirement 27.5).

#### 10.7 Onboarding (requirement 28)

A short scripted scene at the Graveyard Gate before Zone 1, about 30 s: step 1 "Walk to the gate" (WASD or arrows until the player has moved 2 m), step 2 "Look at the lantern" (aim within 10 degrees of a lantern), step 3 "Shoot the ghost that says 1/2 = 2/4" with one hand written practice multiple choice question checked by `checkAnswer` with no session. "Skip" and Enter end it at any time. A `hollowmere.onboarded.v1` flag in `localStorage` stops it from running again. Steps show as Mortimer subtitles when subtitles are on, or in the orders box otherwise (requirement 28.6).

### 11. COULD tier (requirements 29 to 32)

| Feature | Design |
|---|---|
| Collectibles | `rules/collectibles.ts` (pickup radius test, count) and one instanced candy mesh with at least 3 pickups per zone placed off the main path in `ZoneWorldDef.pickups`. The count is app state, never sent to the session (requirement 29) |
| Local leaderboard | `rules/leaderboard.ts`: `parseBoard(raw)` (bad JSON or shape gives an empty board), `insertRun(board, run)` (sort by score, then accuracy, keep 5), key `hollowmere.leaderboard.v1.<packId or showcase>`, no network (requirement 30) |
| Midnight mode | Settings flag: wisp speed x1.3 in Zones 2 to 4, control hints hidden, `simScale('explanation')` = 1, card and lock stay, wax rules unchanged, "Midnight" tag on results and in the leaderboard (requirement 31) |
| Second map | A second set of four `ZoneWorldDef` entries with a non graveyard theme, chosen on the title screen. Same rules, same session, same budgets (requirement 32) |

### 12. Performance (requirement 19)

#### 12.1 Draw call budget

Each visible mesh costs one draw in the scene pass, one in the normal pass, and one in the shadow pass when it casts shadows. Overlay and viewmodel objects cost one draw each. The post stack is a fixed cost. The environment numbers are ceilings: the first zone task measures the real values with F3 and `window.__perf`, and the layout is trimmed if a zone goes over.

| Item | Meshes | Passes | Graveyard Gate | Market Street | The Crypt | Bell Tower |
|---|---|---|---|---|---|---|
| Environment (instanced layout, stones, windows, sky) | per zone | 2 to 3 | 110 | 170 | 130 | 120 |
| Post stack and embers overlay | fixed | 1 | 12 | 12 | 12 | 12 |
| Viewmodel (body and hull) | 2 | 1 | 2 | 2 | 2 | 2 |
| Wisp bodies and signs | 2 | 3 and 2 | 5 | 5 | 5 | 5 |
| World parchment | 1 | 2 | 2 | 2 | 2 | 2 |
| Puzzle objects (candles, flames, tags, chains, altar face) | up to 5 | 2 to 3 | 12 | 12 | 12 | 12 |
| Skeletons (merged skinned mesh each) | 1 per actor | 3 | 0 | 9 | 6 | 6 |
| Bone heap, daze stars | 2 | 3 and 1 | 0 | 4 | 4 | 4 |
| Pumpkin Warden, hull, scroll, seeds | 5 | 2 to 3 | 0 | 0 | 0 | 14 |
| Street lamps (SHOULD) | 2 | 3 | 6 | 6 | 6 | 6 |
| VFX sprites | 3 | 1 | 3 | 3 | 3 | 3 |
| Bats (SHOULD) | 1 | 3 | 0 | 3 | 3 | 3 |
| **Total ceiling** | | | **152** | **228** | **185** | **189** |

If skeleton parts cannot be merged (section 5.8), the skeleton row grows by the part count (for example 6 parts: 54 in Market Street), which keeps Market Street at 273, still under 300. The perf check flags any zone at or above 280 so there is margin.

#### 12.2 Allocation free frame loop

- Every per frame rule works on structs created once (section 3, per frame style). Effects are returned as numbers.
- Views own scratch `Vector3`, `Matrix4`, `Quaternion` and `Color` objects as private fields, like `PlayerController` and `LanternLights` already do.
- `TargetSet` is typed arrays. `nthFromLeft` and `firstHit` use preallocated buffers.
- Pools: wisps (16), signs (8 slots), skeletons (3, then 4), bone pieces (24), daze stars (12), seeds (12), chain links (64), candles (8), VFX sprites (256), subtitle ring (8).
- No closures, `forEach`, spread, template strings, `Array.prototype.map` or `filter` inside `frame` and the per frame steps. Event listeners are bound once (arrow function fields, like `PlayerInput`).
- HUD setters compare numbers before creating any string.
- Kit calls (`next`, `checkAnswer`, `buildReport`, `pickLine`) run only in event handlers.
- Verification: a 60 second Zone 2 run with `?stress=1` under the Chrome DevTools allocation timeline (requirement 19.4), recorded in the task notes. The rule is also reviewed in code: per frame functions carry a `/** Allocation free. */` doc line, as the existing code does.

#### 12.3 First load

The first load is everything fetched until the title buttons are interactive: the JS bundle, CSS, fonts, the Market Street and Graveyard Gate models, the showcase pack (bundled) and the sign atlas canvas (no file). The registry total today is 1.29 MB for all 37 models, so the new zone models and the code made viewmodel and boss leave a wide margin under 15 MB (requirement 19.3). Audio and the Crypt and Bell Tower models load after the title, so they never delay it. The perf script sums `PerformanceResourceTiming.transferSize` up to the title ready mark (`performance.mark('hlk-title-ready')`) and fails above 15 MB.

#### 12.4 Measuring

`apps/hollowmere/scripts/perf.mjs` (run with `node scripts/perf.mjs` from the app folder through `cwd`, against a running dev server):

1. Opens Chrome with GPU (headed, not SwiftShader) at 1920x1080 through `playwright-core`.
2. For each zone: loads `?zone=N&stress=1&perf=1&seed=1`, waits for the zone, records 30 s.
3. Reads `window.__perf` (`fpsAvg`, `fpsMin`, `drawCallsMax`, `drawCallsAvg`) and the first load bytes.
4. Prints a table and exits with code 1 when `fpsAvg < 60`, `drawCallsMax >= 300` or the first load is 15 MB or more.

Frame rate on the reference mid range laptop is a manual run of the same script, because a CI machine is not a mid range laptop. The draw call and load checks are machine independent.

## Data Models

### Kit session state (changed)

| Field | Type | New | Notes |
|---|---|---|---|
| `pack`, `status`, `current`, `difficulty`, `score`, `streak`, `longestStreak`, `answered`, `unasked`, `comebacks`, `maxQuestions`, `comebackGap`, `rngState`, `log` | as today | no | Unchanged meaning |
| `repeatRounds` | `boolean` | yes | From `SessionOptions.repeatRounds`, default `false` |
| `round` | `number` | yes | 1 at start, +1 per new round |

The state stays plain JSON data. `SessionEvent` gains the optional `types` on `answer` and the `resetStreak` member.

### Zone rules (`rules/zones.ts`)

| Zone | `quota` | `types` | `skeletonCap` | `startTimeOfDay` | `wrongAnswerWax` | `wispMaxSpeed` (m/s) |
|---|---|---|---|---|---|---|
| Graveyard Gate | 2 | `multipleChoice` | 0 | 0 | 0 | 0.5 |
| Market Street | 3 | `multipleChoice` | 3 | 0.2 | 5 | 1.2 |
| The Crypt | 2 | `numeric`, `order`, `match` | 2 | 0.5 | 5 | 1.2 |
| Bell Tower | 3 | all four | 2 | 0.7 | 5 | 1.2 |

### Tuning constants

All numbers from the requirements live as named exports in the rule modules, so tests and code share them.

| Constant | Value | Module | Requirement |
|---|---|---|---|
| `SHOT_INTERVAL_SECONDS` | 0.3 | `blaster.ts` | 5.4 |
| `TURN_RATE` | π/2 rad/s | `PlayerController.ts` | 5.6 |
| `DISMISS_LOCK_SECONDS` | 1.5 | `explanationLock.ts` | 8.5 |
| `EXPLANATION_SCALE` | 0.2 | `timeScale.ts` | 8.4 |
| `SKELETON_SPEED_FACTOR` | 0.5 of `WALK_SPEED` (4.2 m/s) | `skeletonBrain.ts` | 10.1 |
| `SPAWN_INTERVAL_SECONDS` | 8 | `enemyDirector.ts` | 10.1 |
| `CONTACT_WAX`, `CONTACT_COOLDOWN_SECONDS` | 10, 1.5 | `candle.ts`, `skeletonBrain.ts` | 10.3 |
| `KNOCKBACK_DISTANCE`, `KNOCKBACK_SECONDS`, `DAZE_SECONDS` | 1.5 m, 0.2 s, 2 s | `skeletonBrain.ts` | 10.4 |
| `COLLAPSE_RADIUS`, `BONE_PILE_SECONDS` | 10 m, 5 s | `skeletonBrain.ts` | 10.8, 10.10 |
| `REASSEMBLE_SECONDS`, `POST_REASSEMBLE_SAFE_SECONDS` | 1, 1 | `skeletonBrain.ts` | 10.10 |
| wrong answer wax | 5 (Zones 2 to 4) | `zones.ts` | 11.2 |
| `RELIGHT_WAX`, `DIM_SECONDS`, `RELIGHT_GRACE_SECONDS` | 50, 1, 3 | `candle.ts` | 11.6, 11.9 |
| `SEED_COUNT`, `SEED_SPEED`, `WIND_UP_SECONDS`, `SEED_WAX` | 3, 3 m/s, 0.5 s, 5 | `boss.ts`, `candle.ts` | 16.6, 16.8 |
| `VICTORY_SECONDS` | 4 | `screenFlow.ts` | 16.10 |
| stars thresholds | 0.9, 0.7 | `stars.ts` | 18.4 |
| `TIME_OF_DAY_STEP`, `STEP_BLEND_SECONDS`, `FINAL_BLEND_SECONDS` | 0.1, 1, 3 | `dawn.ts` | 26.2, 26.6, 26.7 |
| ability unlocks and cooldown | 3, 5, 7; 20 s; flash 3 s; bomb 8 m; shield 8 s | `abilities.ts` | 22 |
| `MAX_ENEMIES` | 4 | `enemyDirector.ts` | 23.5 |
| subtitle time | 2 s + 50 ms per character | `subtitles.ts` | 25.9 |

### Settings in `localStorage`

Key `hollowmere.settings.v1`, value JSON:

```json
{ "sensitivity": 1, "highContrast": false, "volume": 0.7, "subtitles": true, "relaxed": false, "midnight": false }
```

`parseSettings` takes each field only when it has the right type and range, and uses the default otherwise. Other keys: `hollowmere.onboarded.v1` (`"1"`), `hollowmere.leaderboard.v1.<packId>` (COULD). All storage access goes through one `storage.ts` wrapper that catches `SecurityError` and quota errors and then works in memory.

### Leaderboard entry (COULD)

```json
{ "initials": "ABC", "score": 1240, "accuracy": 0.92, "stars": 3, "date": "2026-11-30", "mode": "normal" }
```

`initials` is optional, up to 3 letters A to Z. `mode` is `normal`, `relaxed` or `midnight`.

### Target set layout

`TargetSet` holds up to 32 spheres in typed arrays: position (`x`, `y`, `z`), `radius`, `kind` (`TargetKind`), `ref` (option index, item index, spirit index or pool slot), `screenX`, `onScreen` and `answerTarget`. Views clear `count` and write their spheres every frame, so the set always reflects the current frame.

### Frame model for the HUD

```ts
interface HudFrame {           // one preallocated object, written by Game every frame
  wax: number;
  streak: number;
  score: number;
  zoneDone: number;
  zoneQuota: number;
  bossSegments: number;        // -1 when hidden
  crosshair: boolean;
}
```

The text values (prompt, orders, subtitles) are set through the HUD setters at event time, not through the frame model.

### Zone world definition

See `ZoneWorldDef` in section 6.1. Layouts are arrays of `LayoutEntry` (existing format), always passed through `parseLayout` with the zone's `LayoutBounds`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Reflection on the prework: it listed about 70 testable criteria. Criteria that test the same rule were merged. Examples: the skeleton criteria 10.3 to 10.10 form one state machine property; quota counting, the next zone filter and boss phases form one progress property; the candle criteria form one candle model property; requirement 26.14 already lists the dawn invariants, which form one property. Criteria that are only checked once (content files, layouts, screens) stay as unit examples in the testing strategy.

Generators shared by the kit properties: `arbPack` (8 to 16 questions of all four types and difficulties 1 to 5, built to pass `validatePack`), `arbSeed`, `arbTypes` (any subset of `QUESTION_TYPES`, including empty), and `arbAnswerScript` (a list of `{ correct: boolean, types }` steps, answered with the existing `answerFor` helper).

Properties 1 to 6 cover the kit, 7 to 34 the app MUST tier, and 35 to 38 the SHOULD and COULD tiers.

### Property 1: Type filter prefers wanted types and falls back only when needed

*For any* pack, seed, start difficulty and answer script with arbitrary type filters, every non comeback question the session picks (the first pick of `createSession` included) is of a wanted type whenever the eligible pool held at least one question of a wanted type, and is a Fallback_Question only when the eligible pool held none. In both cases the picked question has the smallest difficulty distance to the target among the pool it was drawn from.

**Validates: Requirements 2.1, 2.4, 2.5**

### Property 2: A filter of all four types changes nothing

*For any* pack, seed, session options and answer script, a session given `types: QUESTION_TYPES` at creation and on every answer produces states equal (`toEqual`) to a session given no `types`, after every step. The same holds with `repeatRounds` off for both, where the session finishes at the same step.

**Validates: Requirements 2.2, 2.3, 2.12**

### Property 3: Comebacks come back exactly once, before new questions

*For any* pack, seed, answer script and type filters, every wrong answer to a non comeback question is followed by exactly one comeback of the same question, served no earlier than `comebackGap` answers later, and no new question is served while a comeback is due.

**Validates: Requirements 2.6, 2.18**

### Property 4: Adaptive difficulty is unchanged by filters

*For any* pack, seed and answer script with arbitrary filters, the target difficulty stays within 1 to 5, and each log entry's `difficultyAfter` equals `updateDifficulty` applied to the previous tracker and that answer.

**Validates: Requirements 2.7**

### Property 5: Repeat rounds keep the session going without repeats

*For any* pack, seed and answer script of any length with `repeatRounds` on and no `maxQuestions`: the status stays `active` with a current question after every answer; within one round no question is asked twice except as a comeback; at every round start `unasked` holds every pack index except the one picked; score, streak, longest streak, difficulty, pending comebacks and log continue across the boundary as if no round change happened; and when the pack has more than one question, the first question of a new round differs from the last question asked.

**Validates: Requirements 2.9, 2.10, 2.11, 2.18**

### Property 6: Streak reset changes only the streak

*For any* reachable session state, `next(state, { type: 'resetStreak' })` equals `{ ...state, streak: 0 }` when the session is active, and is the same object when the session is finished.

**Validates: Requirements 2.13, 2.14, 2.18**

### Property 7: The correctness preview agrees with the session

*For any* showcase or generated pack question and any response of that question's shape (right, wrong or malformed), `checkAnswer(question, response).correct` equals the `correct` field of the log entry that `SessionHost.answer` appends for the same response.

**Validates: Requirements 1.4, 7.1**

### Property 8: Only validated packs reach a session

*For any* input given to `loadPack` through a mocked fetch (valid packs, packs with one field corrupted, non JSON text, oversized bodies, failed requests), the result is `ok: true` exactly when the body parsed and `validatePack` returned `ok: true`. *For any* query string, `resolvePackRequest` returns `remote` only with an id matching `PACK_ID_PATTERN`, and no fetch is made for a `badId`.

**Validates: Requirements 1.2, 3.4, 3.5**

### Property 9: Zone progress counts quota answers and picks the right filter

*For any* sequence of correct and wrong answers (of any question type) applied from `startRun()` with `enterNextZone` after each zone completion, `correctInZone` equals the correct answers given in the current zone and never exceeds its quota, `quotaAnswers` equals the sum of the completed quotas plus `correctInZone`, the outcome is `zoneComplete` exactly when a quota is met in Zones 1 to 3 and `levelComplete` exactly when the Bell Tower quota is met, the boss phase equals `correctInZone + 1` in the Bell Tower, and `typesForNextPick` returns the next zone's types exactly for a correct answer that meets a quota in Zones 1 to 3 and the current zone's types otherwise.

**Validates: Requirements 7.3, 9.11, 12.4, 13.1, 14.1, 15.1, 16.2, 16.5, 16.7**

### Property 10: Any valid pack plays from Zone 1 to the results

*For any* generated valid pack of 8 to 16 questions and any seed, a scripted run (session plus progress plus crypt rules) that answers each question right or wrong by a generated script, with at least one right answer every 6 answers, reaches `levelComplete` with the session still active, and the session log length equals the number of answers given in the run, so the report covers every answer.

**Validates: Requirements 3.7, 12.10, 18.5**

### Property 11: Zone 1 stays easy with the showcase pack

*For any* seed and any answers in Zone 1, every new question the session serves in Zone 1 with the showcase pack is a `multipleChoice` question of difficulty 1.

**Validates: Requirements 13.2**

### Property 12: Crypt routing always finds a closed station

*For any* sequence of question types and results in the Crypt, while fewer than two stations are open: `routeQuestion` returns a closed station; it returns the station of the question's own type when that station is closed, and the first closed station along `CRYPT_PATH` otherwise; a correct result opens exactly the routed station; a wrong result opens nothing; and `exitOpen` turns true exactly when the second station opens, which is the same answer at which the zone progress reports `zoneComplete`.

**Validates: Requirements 15.2, 15.3, 15.4, 15.5, 15.6**

### Property 13: The candle stays in range and always relights

*For any* sequence of contact hits, seed hits, wrong answers, card dismissals and time steps, in any zone and with or without Relaxed_Mode and Wax Shield: wax stays within 0 and `MAX_WAX`; Zone 1 and Relaxed_Mode never lose wax; a wrong answer in Zones 2 to 4 costs 5 wax unless the candle is already out; contact costs 10 and seeds cost 5 only outside the relight grace and outside the shield; every time wax reaches 0, exactly one `StartDim` follows, never while the explanation card is shown; and exactly `DIM_SECONDS` of real time after it the candle reads `RELIGHT_WAX` with 3 seconds of grace.

**Validates: Requirements 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.9, 16.8, 22.6, 27.3**

### Property 14: Time of day follows quota answers only

*For any* sequence of correct answers, wrong answers, candle outs, zone completions and restarts, after the blends settle: the value stays within 0 and 1; it equals 0.1 times the Quota_Answers since the last restart; it never decreases except on a restart, where it becomes 0; at each zone start it equals that zone's start value (0, 0.2, 0.5, 0.7); it is 1 after the third boss phase; the last step takes 3 seconds and every other step 1 second; and the lit street lamps are exactly those of the completed zones.

**Validates: Requirements 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7, 26.8, 26.11, 26.13, 26.14**

### Property 15: Skeletons follow the state machine and are never removed by the blaster

*For any* sequence of blaster hits (from any direction), collapses and time steps applied to a spawned skeleton brain: the mode is never `inactive` unless the zone was cleared; after a hit the skeleton moves 1.5 m away from the player over 0.2 s (before collider correction) and then stays in place for 2 s from the last hit; `canDamage` is true only while walking with the contact cooldown over; two damage events of one skeleton are at least 1.5 s apart; a bone pile is neither shootable nor harmful; a bone pile reassembles 5 s after its last collapse, the reassembly lasts at most 1 s, and the skeleton deals no damage for 1 s after it.

**Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.7, 10.9, 10.10**

### Property 16: A correct answer collapses exactly the skeletons in range

*For any* set of skeleton brains with arbitrary positions and modes and any player position, applying the correct answer collapse with radius r (10 m, or 8 m for the Candy Bomb) turns exactly the active skeletons within distance r into collapsing skeletons, restarts the timer of the bone piles within r, and leaves every brain outside r unchanged.

**Validates: Requirements 7.5, 10.8, 22.5**

### Property 17: The enemy director respects caps and the spawn interval

*For any* zone, Relaxed_Mode flag and sequence of time steps and collapses, the number of alive skeletons (bone piles and reassembling included) never exceeds the zone's Skeleton_Cap (0 in Zone 1 and in Relaxed_Mode), the total of all enemy kinds never exceeds 4, and two spawns are at least 8 seconds apart.

**Validates: Requirements 10.1, 10.14, 13.4, 23.5, 27.2**

### Property 18: Capsules never end up inside colliders

*For any* generated set of axis aligned wall boxes, start position outside them and sequence of moves (walking and knockback pushes), a `CapsuleBody` ends every step with its center at least its radius minus a small tolerance away from every box, and inside the walk bounds.

**Validates: Requirements 10.11**

### Property 19: The explanation card cannot be dismissed early

*For any* sequence of real time steps and dismiss attempts, a dismiss attempt succeeds exactly when the card is shown and at least 1.5 seconds of real time have passed since it appeared; the prompt is visible exactly when `canDismiss` is true; and the simulation scale never changes the lock time.

**Validates: Requirements 8.5, 8.6, 8.9**

### Property 20: Input during the card never fires a shot

*For any* sequence of key and mouse events routed while the screen goes between `playing` and `explanation`, every event received while the screen is `explanation` produces no fire action and is marked consumed, and the event that dismisses the card produces no fire action.

**Validates: Requirements 8.8**

### Property 21: The blaster fires at most every 0.3 seconds and never runs dry

*For any* sequence of fire attempts and real time steps, accepted shots are at least 0.3 seconds apart, and an attempt made 0.3 seconds or more after the last accepted shot is always accepted.

**Validates: Requirements 5.4**

### Property 22: Hitscan returns the closest unblocked target

*For any* set of target spheres, ray and wall distance, `firstHit` returns the same index as a brute force reference: the sphere with the smallest entry distance along the ray among those whose entry distance is less than the wall distance, or -1 when there is none.

**Validates: Requirements 5.2, 5.3**

### Property 23: Digit keys pick the Nth answer target from the left

*For any* target set with arbitrary screen positions, visibility flags and kinds, and any n from 1 to 8, `nthFromLeft(set, n)` returns the answer target that is Nth when the on screen answer targets are sorted by `screenX`, or -1 when there are fewer than n.

**Validates: Requirements 5.7, 9.9**

### Property 24: The candle row submits the lighting order

*For any* order puzzle size from 2 to 8 and any sequence of candle shots, `lit` never holds an index twice, shooting the most recently lit candle removes it, `orderResponse` is `null` until every candle is lit, and when it is not null it equals the order in which the candles currently lit were lit. Driven through `QuestionPresenter` with a recording `SessionHost` stub and a candle, an undo shot never produces a kit `answer` call and never changes wax.

**Validates: Requirements 9.3, 9.4**

### Property 25: Spirit chains form a one to one binding

*For any* match puzzle of 2 to 8 pairs and any sequence of left and right spirit shots, no right spirit is bound to two left spirits, shooting a bound spirit releases its chain, `matchResponse` is `null` until every left spirit is bound, and when it is not null it maps each left value to the right value of the spirit bound to it.

**Validates: Requirements 9.5, 9.6, 9.7**

### Property 26: The rune keypad keeps what was typed

*For any* sequence of key presses, `NumericEntry.text` holds only digits, "/", ".", and spaces and is at most 12 characters long, and any edit that changes the text clears `submitted`. *For any* string of allowed characters up to 12 long, typing it key by key then pressing Enter submits exactly that string (no trimming), unless the string is empty or spaces only, in which case Enter does nothing and returns the same state.

**Validates: Requirements 9.1, 9.2**

### Property 27: Signs show the kit marker at a readable size

*For any* option index from 0 to 4, option text and text measure function, the sign content uses `answerMarker(index)` and the option text unchanged, and `fitSign` never returns a text height below `SIGN_MIN_TEXT_METERS`.

**Validates: Requirements 6.2, 6.3**

### Property 28: Wisps never exceed the zone drift speed

*For any* seed, wisp count from 1 to 5, zone and time, the speed of every wisp along its drift path is at most the zone's `wispMaxSpeed` (0.5 m/s in Zone 1, times 1.3 in Midnight_Mode in Zones 2 to 4) and the wisp stays inside the zone's wisp area.

**Validates: Requirements 13.3, 31.2**

### Property 29: The explanation card teaches the right answer

*For any* valid question of any type and any wrong response, the card content holds the kit feedback for that response, the question explanation (once), and `correctAnswerText(question)`, which names the correct option for `multipleChoice`, the answer for `numeric`, the items in `correctOrder` for `order`, and every pair for `match`.

**Validates: Requirements 8.3, 8.10**

### Property 30: Results show stars that agree with the accuracy

*For any* learning report, the results model shows `accuracyPercent(report.accuracy)` as a whole number from 0 to 100, gives 3 stars exactly when accuracy is at least 0.9, 2 stars when at least 0.7 and below 0.9, and 1 star otherwise, so a shown percent of 90 or more always has 3 stars and a shown percent from 70 to 89 always has 2; it lists every skill of the report with the label "Mastered", "Practising" or "Needs help" matching its status, and every weakest skill with its tip.

**Validates: Requirements 18.2, 18.3, 18.4**

### Property 31: Pausing never loses the card or the screen

*For any* sequence of screen events, the screen flow only reaches states of the state machine diagram; a `pause` from `playing` or `explanation` followed by `resume` returns to the same screen; and `restartLevel` followed by `cancelRestart` returns to `paused` with the same `resumeTo`.

**Validates: Requirements 4.4, 4.5, 8.7**

### Property 32: Settings survive a save and load

*For any* valid settings, `parseSettings(serializeSettings(s))` equals `s`. *For any* string, `parseSettings` returns settings within the allowed ranges, and `relaxed` and `midnight` are never both true after `withSetting`.

**Validates: Requirements 4.7, 24.7, 27.1, 31.1**

### Property 33: Arrow keys turn at 90 degrees per second

*For any* turn input in {-1, 0, 1} and frame delta up to `MAX_DELTA`, one `PlayerController.update` changes the yaw by exactly the input times `TURN_RATE` times the delta, and the pitch stays within the existing pitch clamp.

**Validates: Requirements 5.6**

### Property 34: The streak meter fill tracks the session streak

*For any* streak value of 0 or more, the fill is within 0 and 1, never decreases as the streak grows, reaches 1 at `STREAK_FILL_MAX` and above, and the bonus marker sits at `STREAK_BONUS_FROM / STREAK_FILL_MAX`.

**Validates: Requirements 17.4**

### Property 35: Abilities unlock by streak and never touch the session

*For any* sequence of session streak values, ability key presses and time steps, a use succeeds exactly when the streak is at least the ability's unlock streak (3, 5, 7) and at least 20 seconds passed since its last successful use, and the session state object is the same before and after every ability use.

**Validates: Requirements 22.2, 22.3, 22.7, 22.8**

### Property 36: Subtitles queue without overlap and replay with the seed

*For any* sequence of enqueued lines and real time steps, at most one line shows at a time, lines show in the order they were queued, and each shows for at least `2 + 0.05 * length` seconds. *For any* seed and trigger sequence, two narrators seeded with `seedToState(seed)` produce the same lines.

**Validates: Requirements 25.9, 25.10**

### Property 37: Screen shake stays small and never moves the aim

*For any* sequence of shake triggers and frame deltas, the camera offset is at most 0.03 rad and is zero 0.2 seconds after the last trigger, the stored yaw and pitch are unchanged by the shake, and no offset is applied when reduced motion or Relaxed_Mode is on.

**Validates: Requirements 24.2, 24.3**

### Property 38: The local leaderboard stays sorted, short and safe

*For any* stored string, `parseBoard` returns a valid board (empty for bad data). *For any* board and run, `insertRun` returns at most 5 runs sorted by score, then accuracy, both descending, and keeps the 5 best of the old runs plus the new one.

**Validates: Requirements 30.2, 30.3, 30.5**

## Error Handling

Handled errors never use `console.error`, so "no console errors" (requirement 19.7) stays a useful signal. Expected failures log one `console.warn` line at most.

| Failure | Detection | What the player sees | Recovery |
|---|---|---|---|
| Pack request fails (network error, timeout after 8 s, HTTP not 200, `/api` not deployed) | `loadPack` returns `ok: false, reason: 'network' or 'notFound'` | Error screen: "The spirits could not reach this lesson." and "Play the demo" | "Play the demo" loads the showcase pack (requirement 3.5) |
| Bad pack id in the URL | `resolvePackRequest` returns `badId` | Same error screen with "This game link looks broken." | "Play the demo" |
| Body not JSON or larger than 1 MB | `JSON.parse` throws, size check | Error screen with "This lesson file could not be read." | "Play the demo" |
| Invalid pack | `validatePack` returns `ok: false` | Error screen listing each `ValidationError.message` (up to 10, then "and N more") with `textContent` | "Play the demo" |
| Showcase pack invalid (a bug) | `validatePack` on the bundled pack | Error screen with the messages | Caught by `showcase.test.ts` before it ships |
| Model load fails for Graveyard Gate or Market Street | `AssetLoader.load` rejects (failed loads are not cached) | Error screen: "Part of Hollowmere did not load." with "Try again" | "Try again" re-runs the world builds; the pack stays loaded |
| Background build of the Crypt or Bell Tower fails | Rejected promise in `ZoneWorlds` | Nothing at first | Retried once when the transition starts. If it fails again, the error screen with "Try again" keeps the session and progress, so the run continues after a successful retry |
| Invalid zone layout (a bug) | `parseLayout` throws `LayoutError` | Error screen in production; full issue list in dev | Caught by the layout tests |
| WebGL context lost | `webglcontextlost` event on the canvas | Pause menu with "Graphics paused. Resume when ready." | `webglcontextrestored` lets Resume continue; textures are re-uploaded by Three.js |
| Pointer lock refused (Chrome blocks a re-lock for about 1 s after Esc, user cancels, iframe policy) | `requestPointerLock()` promise rejects or no `pointerlockchange` within 500 ms | On Play: the zone starts and the lock hint "Click to aim with the mouse" shows; keyboard play works. On Resume: the pause menu stays with "Click Resume again to aim" | The next click on the canvas or on Resume requests the lock again |
| Pointer lock unsupported | `'requestPointerLock' in canvas` is false | Keyboard aiming hint in the orders box | Arrow keys and digit keys cover aiming and picking |
| Clipboard unavailable or denied | `navigator.clipboard` missing or `writeText` rejects | A read only, pre-selected text box with the report | The player copies by hand (requirement 18.8) |
| `localStorage` blocked or full | `SecurityError` or `QuotaExceededError` in `storage.ts` | Nothing | Settings and flags live in memory for the session |
| Audio blocked by autoplay (SHOULD) | Howler's `AudioContext` stays `suspended` after the first gesture | Nothing; visual cues carry the information | `AudioBus` retries `resume()` on the next user gesture |
| Audio file fails to load (SHOULD) | Howler `onloaderror` | Nothing | The game runs silent; visual cues remain |
| Kit throws (a bug, for example a malformed state) | `try` around `SessionHost.answer` | Error screen "Something went wrong. Your report so far is safe." with "Show report" and "Play the demo" | "Show report" builds the report from the last good state |

## Testing Strategy

### Test layers

| Layer | Tool | Where | What |
|---|---|---|---|
| Kit unit tests | Vitest | `kit/test/session.rounds.test.ts`, `kit/test/session.filter.test.ts`, `kit/test/ui.test.ts` | One example per criterion of requirement 2: first pick with a filter, fallback, comeback over the filter, round start, one question pack, `resetStreak` on active and finished sessions, `candleOut` lines and word checks, no "street lamp" in `correct`, no "step" in `boss` |
| Kit property tests | Vitest + fast-check | `kit/test/session.filter.pbt.test.ts`, `kit/test/session.rounds.pbt.test.ts` | Properties 1 to 6 |
| App rule unit tests | Vitest | `apps/hollowmere/src/rules/*.test.ts` | Tables (`ZONES`, `ENEMY_TABLE`, start values), the time scale table, the screen flow happy paths, `correctAnswerText` per type, `packRequest` examples, showcase pack checks, layout checks per zone |
| App rule property tests | Vitest + fast-check | `apps/hollowmere/src/rules/*.pbt.test.ts` | Properties 7 to 38 |
| App structure tests | Vitest (node `fs`) | `src/kitBoundary.test.ts`, `src/rules/purity.test.ts` | No `kit/src` imports, no own copies of kit functions, no `three` or DOM in `src/rules`, no `innerHTML` with pack text (requirement 1.7, 3.6), no "game over" text (requirement 11.11) |
| View checks | Playwright MCP tools and `scripts/shot.mjs` at 1920x1080 | `.shots/<task id>-after.png` | Screens and zones against the concept images |
| Production build checks | `scripts/check-prod-bundle.mjs` | `npm run check:prod --workspace apps/hollowmere` | Requirement 20.4 to 20.6 |
| Performance | `scripts/perf.mjs`, Chrome DevTools | Task notes | Requirement 19 |
| Browsers | Chrome and Firefox | Manual run plus Playwright MCP | Requirement 19.7 |

### Property test configuration

- Library: fast-check (already a dev dependency of the kit and the app). No hand written property framework.
- Each property is one `fc.assert(fc.property(...), { numRuns: 100 })` test or more runs. Property 18 (BVH collision) and Property 10 (full runs) use 100 runs with bounded sizes, so the suite stays fast.
- Each property test carries a comment tag in this format: `// Feature: hollowmere-gameplay, Property 13: The candle stays in range and always relights`.
- Kit properties reuse `kit/test/helpers/sessionHelpers.ts` (`makePack`, `answerFor`, `answerCurrent`, `playSession`) and add an `arbPack` generator that mixes all four question types.
- Per frame rule modules are driven by generated event lists of the form `{ kind, dt }`, so one generator covers timing edge cases (zero deltas, long frames up to `MAX_DELTA`, events on the same frame).
- Property 2 (the model test) is the guard for backward compatibility. It runs before any app task uses the new kit options.

### Unit test balance

Unit tests cover what properties do not: content files (showcase pack counts and skill tags, narrator line wording), tables, one example per screen transition, error cases of `loadPack` with a mocked `fetch` (one per failure kind), and the regression guards (`PlayerController.test.ts` unchanged after the `CapsuleBody` extraction, `hud.test.ts` asserting the ammo readout is gone). Properties carry the input coverage.

### Screenshots and concept comparison

Every task that changes what the player sees ends with a 1920x1080 screenshot saved as `.shots/<task id>-after.png`, placed side by side with its concept image, and a list of the differences found and fixed in the task notes (requirement 21.6).

| Screen or zone | Concept image | How to reach it |
|---|---|---|
| Title | `title.jpg` | `shot.mjs` with `screen=title` |
| Graveyard Gate | `zone1-graveyard.jpg` | `shot.mjs` with `zone=1&seed=1` |
| Market Street core loop and HUD | `gameplay.jpg` | `shot.mjs` with `zone=2&seed=1` |
| The Crypt | `zone3-crypt.jpg` | `shot.mjs` with `zone=3&seed=1` and a `cam=` pose per station |
| Bell Tower boss | `zone4-boss.jpg` | `shot.mjs` with `zone=4&seed=1` |
| Sunrise victory (SHOULD) | `dawn.jpg` | Playwright MCP: `zone=4`, answer the last phase, capture the banner |
| Results | `results.jpg` | `shot.mjs` with `screen=results&seed=1` |
| Explanation card, pause menu, settings, error screen | `gameplay.jpg` for HUD style | Playwright MCP (needs input), `browser_resize` to 1920x1080 before `browser_take_screenshot` |

`shot.mjs` uses SwiftShader, so it is for framing and composition. Colors and bloom are judged on a GPU Chrome capture when they matter.

### Production build checks

- `npm run check:prod --workspace apps/hollowmere` builds to a temp folder and fails on the markers `__player`, `debug-overlay`, `hlk-debug` and `__perf` (requirement 20.5).
- The runtime part opens the production preview, checks `typeof window.__player === 'undefined'`, presses F3 and checks that no `#debug-overlay` exists (requirement 20.6).
- `npm run build --workspace apps/hollowmere` (it already runs `tsc --noEmit`) must pass with no warnings about debug imports.

### Task end checks

Every task ends with `npm run test --workspace apps/hollowmere`, `npm run typecheck --workspace apps/hollowmere`, the same two for `kit` when the kit changed, and a git commit (requirement 21.4). Commands follow `agent-rules.md`: one simple command at a time, run from the repo root with `--workspace`.

## Build Order

This order is input for the tasks phase. The MUST work is ordered so the game is playable end to end (title, Graveyard Gate, Market Street, results) as early as possible, before the Crypt and the Bell Tower. Each step is one deliverable.

### MUST (by November 24, 2026)

| Step | Deliverable | Requirements | Playable after this step |
|---|---|---|---|
| M1 | Kit addition: `types`, `repeatRounds`, `round`, `resetStreak`, `candleOut` lines, narrator wording, README, Properties 1 to 6 | 2 | |
| M2 | Dev tools behind the DEV guarded dynamic import, `window.__player`, `?seed=`, `?zone=`, `?screen=`, the bundle check script | 20 | |
| M3 | Showcase pack JSON and test; `packRequest`, `packLoader`, loading and error screens | 3 | |
| M4 | Rule modules for the core loop: `zones`, `progress`, `candle`, `stars`, `explanationLock`, `timeScale`, `blaster`, `hitscan`, `screenFlow`, `settings`, `subtitles`, with properties; the kit boundary and purity tests | 1, 21.5 | |
| M5 | `SessionHost`, `Game` skeleton, `InputRouter`, title screen with fly through, settings and pause menus with restart confirm | 4 | Title to an empty street, pause and restart |
| M6 | HUD rework: bind once setters, ammo removed, live region, crosshair, subtitle bar | 17 | |
| M7 | Lantern Blaster: viewmodel pass in `Renderer`, viewmodel, hitscan against the BVH, arrow key turning, digit keys | 5 | Aim and shoot |
| M8 | Answer Wisps with the sign atlas and markers, world parchment, correct burst, wrong split, explanation card, `QuestionPresenter` for `multipleChoice` | 6, 7, 8 | The core loop in Market Street |
| M9 | Zone worlds: `ZoneWorlds`, `PlayerController.setWorld`, `TimeOfDay.refresh`, Graveyard Gate layout and models, Market Street as Zone 2, zone transitions | 12, 13, 14 | Zone 1 to Zone 2 |
| M10 | Results screen from `buildReport`, share report, Seance_Available flag. The level runs the zones listed in `LEVEL_ZONES` (a constant in `zones.ts` that `progress.ts` reads); until M13 and M14 it lists only Graveyard Gate and Market Street, and completing the last listed zone ends the level and opens the results | 18 | **End to end: title, Graveyard Gate, Market Street, results** |
| M11 | Skeletons: `CapsuleBody` extraction, `skeletonBrain`, `enemyDirector`, `SkeletonPool` with merged meshes, knockback, daze, bone piles, collapse on correct answers, contact damage and the candle out relight with the `candleOut` subtitle | 10, 11 | Pressure in Market Street |
| M12 | Puzzle mechanics in any zone: rune altar, candle row, spirit chains, `orderPuzzle`, `matchPuzzle`, `numericEntry`, fallback placement | 9 | Every question type playable |
| M13 | The Crypt: layout and models, three stations, `crypt` routing, exit door | 15 | Zones 1 to 3 |
| M14 | Bell Tower and the Pumpkin Warden: layout, composed boss with hull outline, scroll, phases, seeds, boss bar, victory banner, results after 4 s; `LEVEL_ZONES` now lists all four zones | 16 | **Full level** |
| M15 | Performance pass: `perf.mjs`, draw call table per zone, allocation timeline, first load bytes, Chrome and Firefox run | 19 | |

### SHOULD (by November 28, 2026)

| Step | Deliverable | Requirements |
|---|---|---|
| S1 | Mortimer subtitles for every trigger, radio icon, crackle policy (needs S3 for the sound) | 25 |
| S2 | Dawn progression and street lamps | 26 |
| S3 | Game feel: hit flash, hit marker, shake, VFX polish, Howler.js audio and volume | 24 |
| S4 | Relaxed mode | 27 |
| S5 | Streak abilities on Q, E and R | 22 |
| S6 | Enemy variety: Skeleton Warrior and Bats | 23 |
| S7 | Onboarding | 28 |

S2 comes early in the SHOULD tier because the sunrise is the hero shot for the video.

### COULD (optional, no fixed date)

| Step | Deliverable | Requirements |
|---|---|---|
| C1 | Collectibles | 29 |
| C2 | Local leaderboard | 30 |
| C3 | Midnight mode | 31 |
| C4 | Second map | 32 |

## Replaceable models

The Lantern Blaster, the Pumpkin Warden and the bat are built in code from simple shapes and existing KayKit parts for now. Each one lives in exactly one module that returns an `Object3D` (or geometry and material) plus named parts and clip names:

| Model | Module | Used by | Returns |
|---|---|---|---|
| Lantern Blaster and hand | `src/entities/models/blasterModel.ts` | `Blaster.ts` | `root`, `muzzle`, `chambers`, `hull` |
| Pumpkin Warden | `src/entities/models/pumpkinWardenModel.ts` | `PumpkinWarden.ts` | `root`, `head`, `scrollHand`, `shellMaterial`, `hulls`, `clips` |
| Bat (SHOULD) | `src/entities/models/batModel.ts` | `Bats.ts` | `geometry`, `material`, `wingFlapAttribute` |

A Blender model can replace any of them later by loading a GLB inside the same module and returning the same shape. No rule module, no `Game` code and no other entity changes. `ASSETS.md` lists all three as self made, with a note that they are code built placeholders for planned Blender models.

## Resolved Design Decisions

These were open questions in review and are now decided.

1. **`playwright-core` is a dev dependency** of `apps/hollowmere`, launched with `channel: 'chrome'` against the installed Chrome. It is used only by `scripts/` (production runtime check, perf script, screenshots) and never imported from `src/`. A structure test and the bundle check marker `playwright` keep it out of `dist` (section 9.2). Firefox runs stay manual through the Playwright MCP tools.
2. **Pack endpoint** is `GET /api/pack/<id>`, returning the pack JSON (section 2).
3. **Code built models** for the Lantern Blaster, the Pumpkin Warden and the bat, one module each (see "Replaceable models").
4. **Kit test edit**: the `NARRATOR_CATEGORIES` assertion in `kit/test/ui.test.ts` changes from six to seven names. No session test changes.
5. **Candle row undo** stays: shooting the most recently lit candle unlights it. An undo is never sent to the kit, never counts as an answer and never costs wax (section 3.11, Property 24).
