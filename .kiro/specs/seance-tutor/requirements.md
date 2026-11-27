# Requirements: The Séance Tutor (lean v1)

## Introduction

The Séance Tutor is the second app of Haunted Homework, in `apps/seance`. It is a small, calm 2D spirit board tutor, the quiet counterpart of Hollowmere. A friendly spirit asks one question at a time, the answer options are written around a candlelit board, and a planchette glides to the player's choice. It is served at `/seance/` on the same Vercel site.

This spec is deliberately lean. It follows `product.md`, `game-design.md` section 4, `art-style.md` and `tech.md`, with these changes that the owner asked for and that override `game-design.md` section 4 for v1: the player picks by click or arrow keys plus Enter (no dragging and holding, no letter by letter spelling), and there are no lives (candles glow brighter on right answers instead).

## Glossary

- **Board**: the spirit board drawn in SVG and CSS, with the answer options placed around it.
- **Planchette**: the small pointer that glides to the chosen option.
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
2. Multiple choice: 3 to 5 options sit around the board, written as plain text with no boxes or icons. The player clicks an option, or moves with the arrow keys and presses Enter. The planchette glides to the option, then the answer is sent to the kit.
3. Numeric: a text field and a "Spell it" button below the board. Enter submits. The planchette glides to the centre of the board.
4. The kit drives everything: `createSession` (preferring playable types, at most 12 answers), `checkAnswer`, `next`, score, streak and adaptive difficulty. The app adds no scoring or checking rules.
5. Right answer: the candles glow brighter and the spirit smiles. Wrong answer: a gentle hint line first, then the explanation card with the correct answer and the reason this option was wrong, taken from the pack. The card stays until the player presses Enter, Space or a button.
6. The narrator is "The Lantern Spirit", a calm, kind spirit with its own small line set in `apps/seance/src/spirit/lines.ts`: at least 4 lines each for welcome, right answer, wrong answer (a gentle hint, never a roast), comeback and finish. Cozy and soft, never scary, no radio jokes. Mortimer stays in Hollowmere. The lines are only picked and shown by the app: choosing right or wrong, and the question order, still come from the kit.

### 4. Results
1. At the end the app shows the score, accuracy, longest streak, the skills to revise and the text from the kit `reportToText(buildReport(session))` in a selectable box.
2. Buttons: "Copy report" (shows the box when no clipboard exists), "Play again" (new seed) and "Back to Hollowmere" (same `?pack` id).

### 5. Look and tone
1. Quiet candlelight: a near black page, one soft warm radial glow in the middle (it blooms warmer on a right answer and dims slightly on a wrong one), one serif font, one amber accent from the kit palette. A single hairline board frame, very faint (about 15% opacity) printed letters, no candle icons, no boxes. Calm and cozy, nothing scary for a 9 year old.
2. The product words are "spirit board" and "Séance Tutor". The common brand name for spirit boards (the owner's banned word, spelled O-u-i-j-a) never appears in code, comments or text of the app. Task 6 greps `apps/seance` for it.
3. No Three.js and no GSAP. Motion is CSS transitions. The built JavaScript for the app is under 60 KB gzipped.

### 6. Accessibility
1. Full keyboard play from the title screen to the results. Focus is always visible, in high contrast against the board.
2. Results and hints are announced through an `aria-live="polite"` region. The question text is real text, not drawn on the canvas.
3. Colour is never the only cue: the selected option has an underline, and answered options carry the words "Right" and "Not quite" (a wrong choice also has a dotted underline). There are no shape icons.
4. `prefers-reduced-motion` turns off typing, gliding and flare animations (the state still changes).
5. Layout works at 390 px wide with no horizontal scroll, and tap targets are at least 44 px.

### 7. Build and deploy
1. `apps/seance` is its own npm workspace and Vite app (plain TypeScript, strict).
2. The root build produces both apps. The Séance output is written to `apps/hollowmere/dist/seance`, so `/seance/` works on the same Vercel site and `/` and `/studio/` stay unchanged.
3. `VITE_SEANCE_URL=/seance/` is set for production builds of Hollowmere, so the "Play in Séance Tutor" (Studio share) and "Try Séance Tutor" (results) buttons appear. They carry the saved pack id, or the name of the bundled lesson being played, so the Séance Tutor opens the same lesson.

### 8. Tests
1. Unit tests for the board model: option positions, arrow key movement with wrap, planchette target.
2. One property test (fast-check, 100+ runs): for any option count and any sequence of keys, the selected index is valid and the planchette target is the position of a real option.
3. Unit tests for the flow model (right, wrong, numeric, finish) and for the playable subset helper in the kit.
