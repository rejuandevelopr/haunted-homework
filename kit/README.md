# @hlk/kit

The Haunted Homework kit: a small TypeScript library for building spooky learning games. It holds everything that is not rendering: the question pack format, the validator, answer checking, adaptive difficulty, scoring, the learning report, and spooky UI tokens and narrator lines.

The kit has no DOM and no Three.js dependency. The only runtime dependency is `zod`.

## Build your own game

```ts
import { buildReport, checkAnswer, createSession, next, reportToText, validatePack } from '@hlk/kit';
import raw from './my-pack.json';

const result = validatePack(raw); // every pack is validated before play, never load raw AI output
if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('\n'));

let session = createSession(result.pack, { seed: 1 });
while (session.current) {
  const { question } = session.current;
  const response = askPlayer(question); // your game: shoot a ghost, drag a planchette, type a number
  console.log(checkAnswer(question, response).feedback); // optional: show feedback
  session = next(session, { type: 'answer', response });
}
console.log(reportToText(buildReport(session)));
```

`askPlayer` is the only part you write. `next` checks the answer, updates score, streak and difficulty, and picks the next question.

## What is in the kit

| Area | Main exports |
|---|---|
| Schema | `questionPackSchema`, `questionSchema`, `toJsonSchema`, types `QuestionPack`, `Question` |
| Validation | `validatePack` returns `{ ok: true, pack }` or `{ ok: false, errors }` |
| Answer checking | `checkAnswer(question, response)` returns `{ correct, feedback }` |
| Fractions | `parseFraction`, `normalise`, `fractionEquals` (`1/2`, `2/4`, `0.5` and `0 2/4` are equal) |
| Session | `createSession`, `next`, plus `createDifficulty`, `updateDifficulty`, `pointsForAnswer` |
| Report | `buildReport`, `reportToText`, `reportToJson` |
| UI | `PALETTE`, `FONTS`, `answerMarker`, `healthLabel`, `pickLine`, `wrongAnswerLines` |

## Answer shapes

`checkAnswer` and `next` take a response that depends on the question type.

| Question type | Response |
|---|---|
| `multipleChoice` | The chosen option index (a number) |
| `numeric` | The typed answer, as text (`"3/4"`, `"1 1/2"`, `"0.75"`) or a number |
| `order` | The item indexes in the order the player chose, first position first |
| `match` | An object from each left value to the right value the player chose |

## Rules the kit enforces

- A multiple choice question has exactly one correct option, and no two options are equal after normalisation.
- Two wrong answers in a row lower the difficulty by 1 (minimum 1). Three right answers in a row raise it by 1 (maximum 5).
- A question is not repeated until all questions were asked, except missed questions, which come back once.
- A right answer scores 100 points, or 150 from the third right answer in a row. Scores never go down.
- The session is a pure state machine with a seeded random generator, so the same seed and answers replay the same game.

## Develop

Run these from the repository root.

```
npm test --workspace kit
npm run typecheck --workspace kit
```

Tests use Vitest. Property based tests (`*.pbt.test.ts`) use fast-check and cover fraction equivalence, validation, answer checking, difficulty bounds and session behaviour.
