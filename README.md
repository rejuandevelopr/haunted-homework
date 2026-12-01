# Haunted Homework

**Turn any lesson into a spooky game students actually want to play.**

A teacher types a topic and one real source. AI writes a question pack, the kit validates every question, and the teacher gets a share link and a QR code. Wrong answers get a short, kind explanation. At the end, a report shows what was mastered and what to revise. No accounts, no student data stored.

Haunted Homework is an open source skeleton for spooky learning games, proven by two very different apps built on it. Built with Kiro for **Kiroween 2026** (category: **Skeleton Crew**).

## Try it

| What | Link |
| --- | --- |
| Hollowmere (3D game, keyboard and mouse) | https://haunted-homework.vercel.app |
| The Séance Tutor (2D, works on phones) | https://haunted-homework.vercel.app/seance/ |
| Lesson Studio (make your own lesson) | https://haunted-homework.vercel.app/studio/ |
| Demo video | https://youtu.be/tnBIqLCa8Ns |

Three lessons are bundled and always work offline: Fractions, The Solar System and Ancient Egypt.

## What is in the repo

| Part | Folder | What it is |
| --- | --- | --- |
| Kit | `kit` (`@hlk/kit`) | Question pack schema, validator, answer checking for six question types, session, scoring, narrator lines, AI lesson builder, learning report, pack loader and bundled lessons |
| Hollowmere | `apps/hollowmere` | A cel shaded 3D first person game in the haunted town of Hollowmere. Shoot the wisp holding the right answer, solve rune and spirit puzzles, beat the Pumpkin Warden and bring back the dawn. Every question is read aloud |
| The Séance Tutor | `apps/seance` | A calm 2D "Ghost Flashlight" game. Your flashlight searches a dark room for the answer, and a friendly ghost pops out when you find it. Plays the same lessons as Hollowmere (`?pack=<name or id>`) |
| Lesson Studio | `apps/hollowmere/studio` | Create, review, edit and share a lesson with a link and a QR code |
| API | `api` | Vercel functions: generate, save and load packs, and cached voice lines. Neon Postgres |
| Kiro | `.kiro` | Specs, steering docs, hooks and MCP config used to build all of it |

Both apps import every piece of learning logic from the kit. Only the game changes.

## Run it locally

```
npm install
npm run dev --workspace apps/hollowmere
npm run dev --workspace apps/seance
```

Other root scripts: `npm run build`, `npm run typecheck`, `npm test`.

The bundled lessons need no backend. To run the Studio and the API, copy `.env.example` to `.env.local` and fill in a Neon `DATABASE_URL`, an `ANTHROPIC_API_KEY`, an `IP_HASH_SALT` and, for voice, `ELEVENLABS_API_KEY`. See `api/README.md`.

## How Kiro was used

- **Specs:** four specs in `.kiro/specs/` (kit core, Hollowmere gameplay, Lesson Studio backend, Séance Tutor), each with requirements, design and tasks in MUST, SHOULD and COULD tiers
- **Steering:** six docs in `.kiro/steering/` for product, tech, game design, art style, plan and agent rules
- **Hooks:** four hooks in `.kiro/hooks/` that run the kit tests, validate lesson packs, check asset licenses and guard the colour palette
- **MCP:** Playwright for screenshots, full level runs and performance checks, and Neon for database branches
- **Kiro power:** Neon, for the database design and branch workflow
- **Property based tests:** fast-check properties across the kit, both apps and the API. 1,600+ tests in total

More detail in `docs/kiro-diary.md`.

## More

- Third party assets and licenses: `ASSETS.md`
- License: MIT
