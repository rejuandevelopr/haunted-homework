# Design: The Séance Tutor (lean v1)

## Shape of the change

```
kit/src/loader/            NEW  packRequest, loadPack, playablePack (no DOM, fetch injected)
kit/src/content/*.json     MOVED from apps/hollowmere/src/content (the 3 bundled packs) + bundled.ts
apps/hollowmere/src/...    packLoader.ts, packRequest.ts, content/bundled*.ts become thin wrappers of the kit
apps/seance/               NEW  Vite app, plain TypeScript, own workspace
```

Why the move: apps may import game logic only from `@hlk/kit` and may never copy it (tech.md). The loader and the bundled packs live in Hollowmere today, so Séance cannot use them without copying. Hollowmere keeps its own file names and signatures, so its tests and screens do not change.

## Kit additions (`kit/src/loader/`)

- `resolvePackRequest(search)` and `loadPack(request, { apiBase, fetchFn })`: the current Hollowmere logic, unchanged (same limits, same messages, same `PackLoadResult`). `import.meta.env` is not read in the kit: the app passes `apiBase`.
- `bundledPackJson(name)`, `BUNDLED_NAMES`, `isBundledName`: the three packs, read from `kit/src/content/*.json`. Tests import the JSON as `@hlk/kit/content/<name>.json` (a `package.json` export).
- `playablePack(pack, types = ['multipleChoice','numeric'])` returns `{ ok: true, pack, skipped } | { ok: false, messages }`. It filters `questions`, then runs `validatePack()` on the copy. Pure data selection, no rules.
- All exported from `kit/src/index.ts` with TSDoc.

## Séance app files

```
apps/seance/
  index.html            fonts link like the Studio page, <div id="app">, aria-live region
  package.json          seance-game, deps: @hlk/kit; dev: vite, vitest, typescript, fast-check (same versions as Hollowmere)
  tsconfig.json         strict, like Hollowmere
  vite.config.ts        base '/seance/', outDir '../hollowmere/dist/seance', emptyOutDir true, publicDir false
  src/main.ts           boot: resolve request, load, playablePack, start the flow, mount views
  src/board/boardModel.ts   pure, see below
  src/game/flow.ts          pure reducer around the kit session
  src/spirit/lines.ts       The Lantern Spirit: its own line set and `pickSpiritLine` (kit seeded generator)
  src/scene/                scene.ts (room, beam, layers, Lights on), sceneModel.ts (ghostVisible, puffVisible)
  src/ui/                   dom.ts (el helper), board.ts (the séance screen), screens.ts (title, message, results), style.css
```

### Board model (pure)

```ts
interface Point { readonly x: number; readonly y: number }       // percent of the board, 0..100
optionPositions(count: number): readonly Point[]                  // count 3..5, evenly spaced on an ellipse, first at top left
moveSelection(index: number, count: number, key: BoardKey): number // ArrowLeft/Up = previous, ArrowRight/Down = next, wraps
planchetteTarget(positions: readonly Point[], index: number): Point // always positions[index]
CENTER: Point                                                     // used for numeric questions
```
`count` outside `MIN_OPTIONS..MAX_OPTIONS` is clamped, so the property "target is a real option" holds for any input.

### Flow model (pure)

```ts
type Phase = 'asking' | 'moving' | 'hint' | 'card' | 'right' | 'done';
interface FlowState { session: SessionState; phase: Phase; selected: number; last: AnswerResult | null; skipped: number }
start(pack, seed, skipped): FlowState         // createSession(pack, { seed, maxQuestions: 12, types: ['multipleChoice','numeric'] })
select(state, key): FlowState                 // board model only
submit(state, response): FlowState            // checkAnswer, then next(session, { type: 'answer', response }); phase right or hint
advance(state): FlowState                     // hint -> card -> asking, or done when session.status is 'finished'
```
No scoring, checking or difficulty code of its own. Views call `submit` a short beat (350 ms, 0 ms with reduced motion) after `choose`, so the chosen answer lights up first.

### Views (Ghost Flashlight)

`src/scene/scene.ts` builds one persistent scene into `#app`: a `<main>` with these layers, bottom to top.

| Layer | What | Masked by the beam |
|---|---|---|
| `.sn-room` | CSS/SVG room: wallpaper, cobweb, window, door, floor, dust | yes, with a 7% floor so the walls are faintly there |
| `.sn-tint` | warm tint where the light falls | follows the beam |
| `.sn-ghosts` | the ghost (right) and the dust puff (wrong) | no |
| `.sn-wall` | the answers, or the title | yes, floor 0: only visible inside the beam |
| `.sn-top` | spirit line, score, the question | no: always readable |
| `.sn-front` | numeric field, banner, explanation card, hint line, panels | no |

- **Beam**: `--bx`, `--by` (px) set by `pointermove` and `pointerdown` (mouse, finger, pen). Any key press hands the steering back to the keyboard (`is-pointer` class off), and then the beam goes to the selected answer through `beamTarget(positions, selected)` (the board model) or to the focused element. The mask radius is `--reach = --beam * --beam-k + --lift * 160vmax`. `--lift` and `--beam-k` are registered `@property` numbers so keyframes can animate them: a right answer runs `--lift` 0 to 1 and back (the room lights up warm), a wrong answer flickers `--beam-k`. "Lights on" and the results screens set `--lift` to 1.
- **Answers**: a real `<ul role="list">` of `<li><button>`, in reading order, placed with `wallPositions(count, seedFrom(questionKey))`: 2 by 3 grid cells picked by the seeded kit generator with a small jitter, so answers never overlap and stay inside the screen. The darkness is CSS only, so a screen reader reads every answer.
- **Ghost**: `ghostVisible(state)` (phase `right` and a correct answer) decides whether the view builds the ghost at all, so it cannot exist before a choice. `puffVisible(state)` does the same for the wrong answer puff.
- **Title**: written on the wall, so it is revealed as the pointer moves. A dim always visible line says how to play.
- **Results and messages**: the room is forced lit (`is-forced`) and the content sits on a readable dark panel. The explanation card is a light panel with dark text.
- **Focus**: a thick amber outline everywhere, and the beam follows focus. The "Lights on" button is a toggle (`aria-pressed`) in the top right corner.
- **390 px**: answers are at most 34% wide, cells are 42% wide, the top block is reserved in the upper 36% of the screen.

### Deploy wiring

- Root `package.json`: `"build": "npm run build:site"` and `"build:site": "npm run build --workspace apps/hollowmere && npm run build --workspace apps/seance"`. Hollowmere first, because its build empties `dist`; the Séance build then only empties `dist/seance`.
- `vercel.json`: `buildCommand` becomes `npm run build:site`. `outputDirectory` stays `apps/hollowmere/dist`. No rewrite is needed: `/seance/` resolves to `dist/seance/index.html`.
- `apps/hollowmere/.env.production` holds `VITE_SEANCE_URL=/seance/` (not a secret). `.gitignore` gets `!apps/hollowmere/.env.production` because it ignores `.env.*`. `.env.example` gets a comment line for the variable.
- The existing share and results code builds the Séance link from `VITE_SEANCE_URL`. Task 5 checks that a relative `/seance/` value gives `/seance/?pack=<id>` and fixes it only if it does not.

## Decisions and trade-offs

| Decision | Alternative | Why |
|---|---|---|
| Move loader and bundled packs into the kit | Séance imports from `apps/hollowmere` | Cross-app imports break the "two separate apps on one skeleton" rule |
| Skip `order` and `match` | Convert to multiple choice | The kit has no such conversion, and inventing one is new game logic |
| Default pack `solar-system` | Write a new Séance pack | Saves credits. `game-design.md` plans a hand written science vocabulary pack, which stays a later option |
| CSS transitions | GSAP (tech.md lists it) | Saves bundle size and a dependency. One planchette move does not need a tween library |
| Real `<button>`s over an SVG board | Everything drawn on canvas | Free keyboard, focus and screen reader support |
| Chained npm scripts in `build:site` | Copy script | One line, no extra file. The chain lives in `package.json`, not in the terminal |

## Testing

- Kit: `playablePack` (filters, reports skipped, rejects a pack left with under 8 questions).
- Hollowmere: its existing `packLoader`, `packRequest` and lesson tests act as the proof that the move changed nothing.
- Séance: `boardModel.test.ts` (positions inside 0..100 and distinct, wrap at both ends, count clamping) with the property test (`// Feature: seance-tutor, Property 1: the planchette always lands on a real option`), and `flow.test.ts` (right answer, wrong answer goes hint then card, numeric fraction, finish gives a report).
