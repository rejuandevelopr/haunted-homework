# Requirements: The Séance Tutor (lean v1)

## Introduction

The Séance Tutor is the second app of Haunted Homework, in `apps/seance`. It is a small, cozy 2D game called "Ghost Flashlight", the playful and quiet counterpart of Hollowmere. You explore a pitch dark old room with a flashlight. A friendly spirit asks one question at a time, the answers are written on the walls and only show inside the beam, and a right answer makes a cute ghost pop out. It is served at `/seance/` on the same Vercel site.

This spec is deliberately lean. It follows `product.md`, `game-design.md` section 4, `art-style.md` and `tech.md`, with these changes that the owner asked for and that override `game-design.md` section 4 for v1: the player picks by click or arrow keys plus Enter (no dragging and holding, no letter by letter spelling), and there are no lives (candles glow brighter on right answers instead).

## Glossary

- **Scene**: the dark old room drawn in CSS and SVG (walls, a door, a window, dust).
- **Beam**: the flashlight. A soft circular CSS mask that follows the mouse or a finger and shows only what it touches.
- **Wall answers**: the answers, written in chalky glowing text at spread out, seeded positions.
- **Playable question**: a `multipleChoice` or `numeric` question.
- **Kit**: `@hlk/kit`. All game logic comes from it.

## Requirements

### 1. Shared pack loading
1. The app loads its pack with the same loader as Hollowmere. That loader moves into the kit so that neither app copies it. No `?pack` means the bundled pack `solar-system`. `?pack=<name>` of a bundled lesson loads it with no network. `?pack=<id>` loads it from `/api/pack/<id>`.
2. Every pack passes `validatePack()` before play, bundled or remote. A pack that cannot be loaded shows one friendly line and a button that plays the bundled lesson. Technical details go to the console only.
3. Hollowmere behaves exactly as before: its existing tests pass unchanged.

### 2. Question types
1. `multipleChoice` and `numeric` questions are playable. Numeric answers accept fractions, as `checkAnswer` does.
2. The kit cannot turn `order` or `match` questions into multiple choice, so they are skipped. The app plays a copy of the pack that holds only playable questions, checked with `validatePack()`. When questions were skipped, the title and results screens say so in one line ("3 puzzle questions only play in Hollowmere.").
3. If the playable copy fails `validatePack()` (for example fewer than 8 questions), the app shows the friendly line from 1.2 and the demo lesson button.

### 3. Playing
1. One question at a time, shown as plain text, with the spirit's line typed out (skipped when the player prefers reduced motion).
2. Multiple choice: 3 to 5 answers are written on the walls at positions that are spread out, seeded per question, never overlap and stay inside the screen. They show only inside the beam. The player clicks (or taps) an answer in the beam, or the arrow keys jump the beam between answers and Enter chooses. A short beat later the answer is sent to the kit.
3. Numeric: a chalk underline field and a "Spell it" button, always visible. Enter submits.
4. The kit drives everything: `createSession` (preferring playable types, at most 12 answers), `checkAnswer`, `next`, score, streak and adaptive difficulty. The app adds no scoring or checking rules.
5. Right answer: a friendly cartoon ghost pops out from behind the chosen answer with a little "Boo!", the room lights up warm for a second, and the score goes up. The ghost never appears before the player has chosen, and never after a wrong answer. Wrong answer: the beam flickers and a little dust puff rises, then the gentle hint line, then a clear lit explanation card with the correct answer and the reason this option was wrong, taken from the pack. The card stays until the player presses Enter, Space or a button.
6. The narrator is "The Lantern Spirit", a calm, kind spirit with its own small line set in `apps/seance/src/spirit/lines.ts`: at least 4 lines each for welcome, right answer, wrong answer (a gentle hint, never a roast), comeback and finish. Cozy and soft, never scary, no radio jokes. Mortimer stays in Hollowmere. The lines are only picked and shown by the app: choosing right or wrong, and the question order, still come from the kit.

### 4. Results
1. At the end the app shows the score, accuracy, longest streak, the skills to revise and the text from the kit `reportToText(buildReport(session))` in a selectable box.
2. Buttons: "Copy report" (shows the box when no clipboard exists), "Play again" (new seed) and "Back to Hollowmere" (same `?pack` id).

### 5. Look and tone
1. Ghost Flashlight: a pitch dark old room (faint walls, a door, a window, drifting dust) and a soft beam made with a radial CSS mask. There is no board, no letters, no planchette and no candles. The question and the spirit's line are always readable at the top in their own dim light. Answers are chalky glowing text, visible only inside the beam. Palette tokens from the kit, one friendly hand-written font, one amber accent. Cute and playful, never scary for a 9 year old. A "Lights on" toggle in the corner lights the whole room (accessibility, and for younger players). The title screen is dark and the beam reveals "The Séance Tutor" as the pointer moves.
2. The product words are "spirit board" and "Séance Tutor". The common brand name for spirit boards (the owner's banned word, spelled O-u-i-j-a) never appears in code, comments or text of the app. Task 6 greps `apps/seance` for it.
3. No Three.js and no GSAP. Motion is CSS transitions. The built JavaScript for the app is under 60 KB gzipped.

### 6. Accessibility
1. Full keyboard play from the title screen to the results. Focus is always visible (a thick amber outline), and the beam goes to whatever has focus, so it is always lit. The answers are a normal list for a screen reader: the darkness is visual only.
2. Results and hints are announced through an `aria-live="polite"` region. The question text is real text, not drawn on the canvas.
3. Colour is never the only cue: the selected answer has a dashed underline, and answered options carry the words "Right" and "Not quite" (a wrong choice is also crossed out). There are no shape icons.
4. `prefers-reduced-motion` turns off typing, the beam flicker, the ghost pop, the dust puff and the drifting dust. A right answer then simply shows the lit room until the player goes on.
5. Layout works at 390 px wide with no horizontal scroll, and tap targets are at least 44 px.

### 7. Build and deploy
1. `apps/seance` is its own npm workspace and Vite app (plain TypeScript, strict).
2. The root build produces both apps. The Séance output is written to `apps/hollowmere/dist/seance`, so `/seance/` works on the same Vercel site and `/` and `/studio/` stay unchanged.
3. `VITE_SEANCE_URL=/seance/` is set for production builds of Hollowmere, so the "Play in Séance Tutor" (Studio share) and "Try Séance Tutor" (results) buttons appear. They carry the saved pack id, or the name of the bundled lesson being played, so the Séance Tutor opens the same lesson.

### 8. Tests
1. Unit tests for the board model, which is now the beam target model: option positions, arrow key movement with wrap, beam target, and the seeded wall layout (inside the screen, never overlapping, same seed same layout).
2. Property tests (fast-check, 100+ runs): for any option count and any sequence of keys, the selected index is valid and the beam target is the position of a real answer; and every wall layout stays inside the area with every pair apart. A unit test also checks that the ghost is only visible after a right answer.
3. Unit tests for the flow model (right, wrong, numeric, finish) and for the playable subset helper in the kit.
