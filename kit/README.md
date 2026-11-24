# @hlk/kit

The Haunted Homework kit: a small TypeScript library for building spooky learning games. It holds everything that is not rendering: the question pack format, the validator, answer checking, adaptive difficulty, scoring, the learning report, and spooky UI tokens and narrator lines.

The kit has no DOM and no Three.js dependency. The only runtime dependency is `zod`.

**Use it:** the kit is not published to npm yet. Use it as an npm workspace of this repo, or copy the `kit` folder into your project.

## Write a pack

A pack is a JSON file. This one shows the shape with two questions:

```json
{
  "id": "my-first-pack",
  "title": "Fractions",
  "subject": "math",
  "gradeBand": "5-6",
  "topic": "Equivalent fractions and fractions of a number",
  "sources": [
    { "title": "Prealgebra 2e (OpenStax)", "url": "https://openstax.org/details/books/prealgebra-2e", "license": "CC BY 4.0" }
  ],
  "questions": [
    {
      "id": "q-01",
      "type": "multipleChoice",
      "difficulty": 1,
      "skillTag": "equivalent-fractions",
      "prompt": "Which fraction is equivalent to 1/2?",
      "options": ["1/4", "2/4", "2/3", "1/3"],
      "correctIndex": 1,
      "explanation": "Multiply the top and bottom of 1/2 by 2 and you get 2/4. It is the same amount, cut into more pieces.",
      "distractorReasons": {
        "0": "1/4 only changed the bottom number. The top has to change the same way.",
        "2": "2/3 comes from adding 1 to both numbers. Multiply instead of adding.",
        "3": "Thirds are smaller pieces than halves, so 1/3 is less than 1/2."
      }
    },
    {
      "id": "q-02",
      "type": "numeric",
      "difficulty": 2,
      "skillTag": "fraction-of-a-number",
      "prompt": "What is 3/4 of 20?",
      "answer": 15,
      "tolerance": 0,
      "explanation": "Divide 20 by 4 to get 5, then multiply by 3. That gives 15."
    }
  ]
}
```

These two questions show the format only. `validatePack` rejects a pack this short: a real pack needs at least 8 questions, spread over at least 2 difficulty levels. For a full example, see [`test/fixtures/fractions-grade5.json`](test/fixtures/fractions-grade5.json).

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
| Session | `createSession`, `next`, plus `createDifficulty`, `updateDifficulty`, `pointsForAnswer`. Options: `types` (preferred question types, also on each `answer` event), `repeatRounds` (new round instead of finishing). Event: `resetStreak` |
| Report | `buildReport`, `reportToText`, `reportToJson`, `needsRevision`. The report keeps the three weakest skills in `weakest`. `reportToText` lists only those under 80% (`REVISE_BELOW_PERCENT`) and says `NOTHING_TO_REVISE` ("Nothing to revise, great work") when there are none |
| UI | `PALETTE`, `FONTS`, `answerMarker`, `healthLabel`, `pickLine`, `wrongAnswerLines`, narrator category `candleOut` |

## Zones, rounds and streak reset

A game with zones can ask for a preferred question type per zone, keep going after every question was asked, and reset the streak without touching anything else:

```ts
let session = createSession(pack, { seed, startDifficulty: 1, repeatRounds: true, types: ['multipleChoice'] });
session = next(session, { type: 'answer', response: 2, types: ['numeric', 'order', 'match'] });
session = next(session, { type: 'resetStreak' });
```

- `types` is a preference. New questions of a wanted type are picked first. When none is left, any type is used (the fallback rule). Comebacks are never filtered. Without `types`, or with an empty list, nothing changes.
- `repeatRounds: true` starts a new round (`state.round` goes up by 1) when every question was asked and no comeback is waiting. Score, streak, difficulty, comebacks and log carry over. The first question of a new round is not the one just asked, when the pack has 2 or more questions.
- `resetStreak` sets `streak` to 0. Score, `longestStreak`, difficulty, current question, comebacks, round and log stay as they are, and no log entry is written. On a finished session it returns the same state.
- The narrator category `candleOut` holds kind lines for the moment a player's candle runs out and is relit: `pickLine('candleOut', state)`.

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
- A pack has at least 8 questions, covering at least 2 difficulty levels.
- A prompt is at most 220 characters and an explanation is at most 200.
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
