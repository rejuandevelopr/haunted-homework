# Requirements: Kit Core (@hlk/kit)

## Goal
A small, reusable TypeScript library that any learning game can use: a question pack format, answer checking, adaptive difficulty, scoring, validation and a learning report. No rendering code.

## 1. Question pack schema
As a game developer, I want one clear format for lesson content so any app can load it.
- A pack SHALL have: id, title, subject, gradeBand (e.g. "5-6"), topic, sources (array of { title, url, license }), questions.
- Supported question types SHALL be:
  - `multipleChoice`: prompt, options (3 to 5), correctIndex, explanation, distractorReasons (one per wrong option)
  - `numeric`: prompt, answer (number or fraction string), tolerance, explanation
  - `order`: prompt, items, correctOrder, explanation
  - `match`: prompt, pairs (left, right), explanation
- Every question SHALL have: id, type, difficulty (1 to 5), skillTag, explanation.
- The schema SHALL be defined once with zod and export both the TypeScript types and a JSON schema.

## 2. Validation
As a teacher, I want generated questions to be correct and fair.
- `validatePack(pack)` SHALL return `{ ok: true, pack }` or `{ ok: false, errors[] }` with readable messages.
- A multiple choice question SHALL have exactly one correct option, and no two options SHALL be equal after normalisation (trim, case, equivalent fractions such as 1/2 and 2/4).
- Numeric answers SHALL parse (integers, decimals, fractions, mixed numbers).
- `order` correctOrder SHALL be a permutation of item indexes.
- `match` pairs SHALL have unique left and unique right values.
- Prompts SHALL be at most 220 characters, explanations at most 200.
- A pack SHALL have at least 8 questions and cover at least 2 difficulty levels.
- Question ids SHALL be unique within a pack.
- A content filter SHALL reject packs with unsafe words for children.

## 3. Answer checking
- `checkAnswer(question, response)` SHALL return `{ correct, feedback }`.
- Numeric checks SHALL accept equivalent forms (0.5, 1/2, 2/4).
- Feedback for a wrong multiple choice answer SHALL use that option's distractorReason when present.

## 4. Adaptive difficulty and session
- `createSession(pack, options)` SHALL pick the next question.
- After 2 wrong answers in a row, difficulty SHALL go down by 1 (minimum 1).
- After 3 right answers in a row, difficulty SHALL go up by 1 (maximum 5).
- A question SHALL NOT repeat until all eligible questions were asked, except missed questions, which come back once later.
- Scoring: base 100 per correct answer, x1.5 streak bonus from 3 in a row, no negative scores.

## 5. Learning report
- `buildReport(session)` SHALL return per skillTag: attempts, correct, accuracy, status ("mastered" at 80%+ with 3+ attempts, "practising", "needs help" under 50%).
- It SHALL list the three weakest skills with a one line revision tip each.
- It SHALL be serialisable to JSON and to a short text summary a teacher can paste.

## 6. Narrator lines
- The kit SHALL export narrator line sets for: correct, wrong, streak, comeback, boss, finish.
- Each wrong line SHALL be followed by the question's explanation (the roast never replaces the teaching).
- The kit SHALL export a `healthLabel(wax)` helper for the candle health bar. `wax` runs from 0 to 100; values outside the range are clamped and non finite values are treated as 0. It SHALL return BURNING BRIGHT at 80 and up, STEADY FLAME at 50 and up, FLICKERING at 20 and up, and ONE LAST SPARK below 20.
- Wax reaching 0 is never game over (the zone restarts), so the lowest label stays ONE LAST SPARK.

## 7. Quality
- 100% of public functions typed and documented with TSDoc.
- Property based tests (fast-check) SHALL cover validation, answer equivalence, difficulty bounds and session behaviour.
- A `README.md` SHALL show how to build a new game on the kit in under 15 lines.
