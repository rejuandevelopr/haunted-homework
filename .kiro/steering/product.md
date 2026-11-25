---
inclusion: always
---

# Product: Haunted Homework (Hollowmere + The Séance Tutor)

## Naming
- **Haunted Homework** is the product name (formerly "Haunted Lesson Kit"). It covers the kit, the Lesson Studio and both games.
- **Hollowmere** is the cursed town and the name of the 3D game set in it. Hollowmere Lane is its level. Hollowmere is not the product name.
- **The Séance Tutor** keeps its name.
- Folders, package names (`@hlk/kit`) and file paths keep their original names. Only user facing text and docs use the new product name.

## One line
Haunted Homework is an open source skeleton for building spooky learning games, proven by two very different apps built on it: Hollowmere (a cel shaded 3D FPS where you shoot the ghost holding the right answer) and The Séance Tutor (a 2D spirit board tutor).

## Hackathon context
- Kiroween 2026, category: **Skeleton Crew**
- Deadline: December 4, 2026, 2:00 PM PT
- Judged on 5 equal criteria: Potential Impact, Technological Implementation (Kiro usage), Design, Innovation, Presentation
- Rule: the repo must hold two separate app folders built from the shared skeleton.

## The problem
- Students find revision and homework boring and drop off.
- Teachers have no time to build engaging practice material.
- The 90s and 2000s edutainment games kids loved (Math Blaster, Typing of the Dead, Flash learning games) are dead. Learning moved to dull worksheet apps.

## The promise
A teacher, parent or student types a topic or pastes lesson notes. In seconds they get a validated question pack and a shareable link to a spooky game that teaches it. When a player gets something wrong, the narrator tutor explains why. At the end, a report shows what was mastered and what to revise.

## Audience
- Students aged 9 to 14 (primary player)
- Teachers and parents (create and share games, read reports)
- Indie and edtech developers (use the kit to build their own learning games)

## The three parts
1. **Kit (`/kit`)**: question pack schema, answer checking, difficulty and scoring, AI lesson builder, validator, learning report, spooky UI tokens and narrator lines. Lean, documented, reusable.
2. **Hollowmere (`/apps/hollowmere`)**: the flagship. First person haunted town. Ghosts carry answers, you shoot the correct one. Locked crypt doors are puzzles. The boss is a multi step problem. Showcase subject: grade 5 to 6 math (fractions, multiplication).
3. **The Séance Tutor (`/apps/seance`)**: small but finished 2D app. Spirits ask questions, the planchette spells answers on a spirit board. Showcase subject: vocabulary and science.

## Learning design rules
- Every question has exactly one correct answer.
- Wrong answers (distractors) are plausible and based on common mistakes, never silly.
- Every wrong answer gets a short, kind explanation (the narrator can roast, but must then teach).
- Difficulty adapts: two wrong in a row lowers difficulty, three right raises it.
- Facts must come from trusted sources. Where possible, ground generated content in open textbooks (OpenStax, CC BY) and cite them in the pack.
- A generated lesson cites the source the teacher gave (title and https link, both required, license "Cited by the teacher"). The server drops any source the model writes, so a citation is never invented.

## Tone
- Spooky but funny, never gory and never scary for a 9 year old. Cartoon only.
- Narrator: a dry, sarcastic ghost radio host who secretly wants you to pass.

## Priorities when time is short
1. Hollowmere polish and the "type a topic, play in seconds" flow.
2. Kit correctness (validator and tests).
3. The Séance Tutor finished but small.
Cut features before cutting polish.

## Non goals
- No user accounts in v1. Sharing by link.
- No multiplayer.
- No open world. One small, dense, beautiful level beats a big empty one.

## Quality bar
- Feels like a finished product: title screen, onboarding, results screen, no dead ends.
- 60 fps on a normal laptop in Chrome.
- Accessible: readable fonts, colorblind safe answer markers, keyboard only play, subtitles for all narrator lines.
