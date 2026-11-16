# Tasks: Kit Core

- [x] 1. Create the `/kit` workspace package
  - package.json (`@hlk/kit`), tsconfig strict, vitest, fast-check, zod.
  - Root package.json with workspaces `kit`, `apps/*`, `api`.
  - _Requirements: 7_

- [x] 2. Fraction math
  - `math/fraction.ts`: parse integers, decimals, fractions, mixed numbers; normalise; equals.
  - Unit tests plus property tests (equivalence, idempotent normalise).
  - _Requirements: 2, 3_

- [x] 3. Question pack schema
  - zod schemas for pack and the four question types, exported types, JSON schema export.
  - Fixtures: `fractions-grade5.json` (12+ questions), `photosynthesis.json` (10+ questions), with sources.
  - _Requirements: 1_

- [x] 4. Validator
  - Rule based `validatePack` covering every rule in requirement 2, plus content filter.
  - Unit tests per rule. Property test: never throws on arbitrary JSON.
  - `distractorReasons` keys are the wrong option's index as a string; check every key points to a wrong option.
  - `correctOrder[k]` is the index in `items` of the item at position k; check it is a full permutation.
  - After this task, run both fixtures through `validatePack()` in a test; both must pass.
  - _Requirements: 2_

- [ ] 5. Answer checking
  - `checkAnswer` for all four types, distractor feedback.
  - Property test: valid MC question has exactly one correct option.
  - _Requirements: 3_

- [ ] 6. Session, difficulty and scoring
  - Pure state machine with seeded RNG, adaptive difficulty, comeback questions, scoring.
  - Property tests: difficulty bounds, no early repeats, score rules.
  - _Requirements: 4_

- [ ] 7. Learning report
  - `buildReport` with skill status, three weakest skills, text summary.
  - _Requirements: 5_

- [ ] 8. UI tokens and narrator
  - Palette tokens from art-style.md, narrator line sets, helper that pairs a wrong line with the explanation.
  - _Requirements: 6_

- [ ] 9. README and public API
  - `index.ts` exports only the public API, TSDoc on everything, README with a 15 line "build your own game" example.
  - _Requirements: 7_
