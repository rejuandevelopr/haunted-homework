# Haunted Homework

Type a topic or paste lesson notes. Get a validated question pack and a shareable link to a spooky game that teaches it. Wrong answers get a short, kind explanation from the narrator. At the end, a report shows what was mastered and what to revise.

Haunted Homework is an open source skeleton for building spooky learning games, proven by two apps built on it. It was built for Kiroween 2026 (category: Skeleton Crew).

## What is in the repo

| Part | Folder | What it is |
|---|---|---|
| Kit | `kit` (`@hlk/kit`) | Question pack schema, answer checking, difficulty and scoring, AI lesson builder, validator, learning report, UI tokens and narrator lines |
| Hollowmere | `apps/hollowmere` | A cel shaded 3D first person game set in the cursed town of Hollowmere. You shoot the ghost holding the right answer |
| The Séance Tutor | `apps/seance` | A calm 2D spirit board tutor, served at `/seance/`. The Lantern Spirit asks, a wooden planchette glides to your answer, and the candles glow brighter when you are right. Plays the same lessons as Hollowmere (`?pack=<name or id>`) |
| Lesson Studio | `apps/studio` | Landing, create, review, share and report screens |
| API | `api` | Serverless functions: generate, save and load packs |

Hollowmere is the name of the town and of the 3D game inside it. Haunted Homework is the name of the whole product. Folders and package names keep their original names.

Not every part exists yet. See `.kiro/steering/plan.md` for the schedule.

## Run it

```
npm install
npm run dev --workspace apps/hollowmere
```

Other root scripts: `npm run build`, `npm run typecheck`, `npm test`.

## More

- Product, game design, art and tech rules: `.kiro/steering/`
- Third party assets and licenses: `ASSETS.md`
- Build diary: `docs/kiro-diary.md`
