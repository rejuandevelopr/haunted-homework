# Design: Kit Core

## Package
`/kit`, published in the workspace as `@hlk/kit`. ESM, TypeScript strict, zero runtime deps except zod.

```
kit/src
  schema/   pack.ts (zod schemas, types, toJsonSchema)
  math/     fraction.ts (parse, normalise, equals)
  validate/ validatePack.ts, rules/*.ts, contentFilter.ts
  engine/   checkAnswer.ts, session.ts, scoring.ts, difficulty.ts
  report/   buildReport.ts, summary.ts
  ui/       tokens.ts (palette from art-style.md), narrator.ts
  index.ts  public API only
kit/test
  *.test.ts         unit tests
  *.pbt.test.ts     property based tests
  fixtures/         sample packs (fractions-grade5.json, photosynthesis.json)
```

## Key decisions
- **Fractions are first class.** `fraction.ts` parses "3/4", "1 1/2", "0.75" into a reduced numerator and denominator. All equality checks go through it. This is the main source of subtle bugs, so it gets the most property tests.
- **Validation is a list of small rules.** Each rule is `(pack) => ValidationError[]`. Easy to test one by one and to explain in the write up.
- **Session is a pure state machine.** `next(state, event) => state`. No randomness inside; a seeded RNG is passed in, so tests are reproducible.
- **Report is derived, not stored.** Built from the session event log.

## Property based tests (the Kiro write up showcase)
| Property | Generator |
|---|---|
| Any fraction equals itself in every equivalent form (a/b == ka/kb) | random ints, k in 2..20 |
| Normalise is idempotent | random fraction strings |
| A valid generated MC question always has exactly one option where checkAnswer is correct | arbitrary valid questions |
| validatePack never throws, always returns ok or errors | arbitrary JSON |
| Difficulty always stays within 1..5 for any answer sequence | random boolean arrays |
| Session never repeats a question before the pool is exhausted (except one comeback) | random packs + answer sequences |
| Score is never negative and never decreases on a correct answer | random sequences |

Each property runs at least 200 cases in CI.

## Fixtures
Two hand written packs (fractions grade 5, photosynthesis) used by tests and by both apps until the AI builder exists.
