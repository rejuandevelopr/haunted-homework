---
inclusion: always
---

# Game Design Document: Haunted Homework

How every part of the product works, screen by screen. The product is called Haunted Homework. Hollowmere is the town and the name of the 3D game. Specs must follow this document. If a spec needs to change something here, ask first.

## 1. The big picture

```
 Teacher / parent / student
          |
          v
 [ Lesson Studio ]  type topic or paste notes
          |
          v
 /api/generate  ->  Claude builds question pack  ->  kit validatePack()
          |                                         (fails? retry once, then show errors)
          v
 KV store (packId)  ->  share link + QR code
          |
          +------------------------+
          v                        v
 [ Hollowmere ]            [ The Séance Tutor ]
 3D FPS                    2D Ouija board
          |                        |
          +---- kit session -------+
                     |
                     v
            [ Learning report ]  shareable link for the teacher
```

Every app loads a pack by id: `?pack=<packId>`. With no pack id, apps load the built in showcase pack.

## 2. Lesson Studio (`/apps/studio`, small web app)

The front door. Also the landing page judges see first.

### Screens
1. **Landing**: headline "Any lesson. A haunted game. In 30 seconds.", short looping clip of Hollowmere, two buttons: "Make a game" and "Play the demo".
2. **Create**: fields: topic (required), grade band (dropdown 3-4, 5-6, 7-8), subject (math, science, language, history, other), paste notes (optional, max 4,000 characters), number of questions (8, 12, 16). Button "Summon the questions".
3. **Generating**: themed loading (candles lighting one by one) with real status lines: "Writing questions", "Checking answers", "Testing for fairness". Under 30 seconds target.
4. **Review**: list of questions as cards. Each card shows type, difficulty, the correct answer highlighted, explanation, and a green "validated" badge. Teacher can edit text, delete a question, or regenerate one. Sources listed at the bottom.
5. **Share**: big buttons "Play in Hollowmere" and "Play in Séance Tutor", copy link, QR code for classrooms.
6. **Report view** (`/report/<sessionId>`): what a student mastered and what to revise. Copy as text button.

## 3. Hollowmere (`/apps/hollowmere`, flagship)

### Fantasy
You are the night watch of Hollowmere, a cursed town where ghosts feed on wrong answers. Each correct answer frees a ghost and relights the town.

### Screens
1. **Title**: haunted street fly through, logo "HAUNTED HOMEWORK", subtitle "Tonight in Hollowmere: Fractions" (the pack title fills the part after the colon), "Play", "Settings".
2. **Onboarding** (skippable, 30 seconds, playable): narrator teaches move, aim, shoot the ghost with the right answer.
3. **Level** (one level, four zones, about 8 to 10 minutes total).
4. **Pause / settings**: mouse sensitivity, volume, subtitles, "relaxed mode" (no timer, no damage), high contrast answer signs.
5. **Results**: score, accuracy, longest streak, stars (1 to 3), skill report, buttons "Play again", "Share report", "Try Séance Tutor".

### The level: Hollowmere Lane
| Zone | Place | Teaches | Content |
|---|---|---|---|
| 1 | Graveyard Gate | Tutorial | 3 easy multiple choice questions, ghosts drift slowly, no damage |
| 2 | Market Street | Core loop | 5 to 6 questions, answer ghosts plus skeleton pressure |
| 3 | The Crypt | Puzzle locks | 2 doors: one `order` puzzle, one `match` puzzle, plus 1 `numeric` altar |
| 4 | Bell Tower | Boss | The Pumpkin Warden: a 3 step problem, each step is one question |

### Time of day: night to sunrise
The level starts at deep night and ends at sunrise, so the player sees their progress in the sky. One value, `timeOfDay` (0 night, 1 sunrise), drives the sky, fog and lights (colors and keys in art-style.md, Time of day).

| Moment | timeOfDay | Look |
|---|---|---|
| Zone 1 start (Graveyard Gate) | 0 | Deep night, moon framed at the street end, thick teal fog |
| Zone 2 start (Market Street) | 0.15 | Night |
| Zone 3 start (The Crypt) | 0.35 | Late night, the moon starts to sink |
| Zone 4 start (Bell Tower) | 0.6 | Dawn: blue sky, orange glow on the horizon |
| Each boss phase cracked | +0.1 | The glow grows |
| Pumpkin Warden defeated | 1 | Sunrise over the street end, blended in over 3 seconds (the hero shot) |

- Within a zone, each correct answer moves `timeOfDay` a small step toward the next zone's start value. Wrong answers never move it back.
- When the candle runs out and the zone restarts, `timeOfDay` returns to that zone's start value.
- Lanterns and candles stay lit at every time of day.
- Debug: in dev builds, hold T to scrub toward sunrise, Shift+T to scrub back.

### Core loop (Zone 2)
1. The question appears on a big floating parchment above the street and in the HUD.
2. 3 to 5 **Answer Wisps** float in, each carrying a lantern sign with one option. Signs also have a shape marker (circle, square, triangle, diamond) so color is never the only cue.
3. Player shoots the wisp with the correct answer using the **Lantern Blaster**.
   - **Correct**: the wisp bursts into light and candy, a street lamp relights, streak goes up, the narrator cheers.
   - **Wrong**: the wisp turns red and splits into two, the narrator roasts, then the **explanation card** appears for 3 seconds (game slows to 20%). The distractor reason is shown.
4. **Skeletons** walk toward the player as gentle pressure. A correct answer stuns all skeletons for 3 seconds. They deal small damage on contact. In relaxed mode they do not exist.
5. Next question. Difficulty adapts through the kit session.

### Question type to gameplay mapping
| Kit type | Hollowmere mechanic |
|---|---|
| multipleChoice | Answer Wisps (shoot the right one) |
| numeric | Rune altar: type the answer on a stone keypad (keyboard), fractions allowed |
| order | Candle row: shoot candles in the correct order to light them |
| match | Spirit chains: shoot a left spirit, then its matching right spirit to bind them |

### Health: the Candle
- Health is a candle on the HUD (100 wax). Skeleton contact takes 10, a wrong answer takes 5.
- At 0 the player does not die. The screen goes dark, the narrator says a line, and you restart the current zone with full wax. No game over screens for kids.

### Boss: the Pumpkin Warden
- Stands at the top of the Bell Tower holding a scroll with a word problem.
- Three phases. Each phase shows one step of the problem as a question. Correct answer cracks the pumpkin shell. Wrong answer makes him throw slow, dodgeable seeds.
- After phase 3 he bursts into candy and the whole town lights up (the hero shot for the video).

### HUD
Top left: orders box (zone goal). Top center: question parchment. Bottom left: candle health with a funny state label. Bottom center: streak meter. Bottom right: score. Subtitles above the bottom center.

### Narrator: Mortimer the Radio Ghost
- Lives in an old radio on the player's belt. Dry, sarcastic, secretly proud of you.
- Every wrong answer line is followed by the explanation. The roast never replaces the teaching.
- All lines are subtitled. Voice through a TTS service with a license that allows public use.

## 4. The Séance Tutor (`/apps/seance`, small 2D app)

### Fantasy
You sit at a candle lit table. A spirit wants to cross over but needs your help answering its questions.

### Screens
1. **Title**: the board fades in, "Begin the séance".
2. **Séance**: Ouija board in the center, spirit portrait top (changes per round), three candles as lives.
3. **Results**: same report component as Hollowmere.

### Mechanic
- The spirit asks the question (typed out letter by letter).
- Multiple choice: the options appear in the four board corners. The player drags the planchette to one and holds for 1 second.
- Numeric: the player spells the answer using the number row.
- Vocabulary: the player spells the word letter by letter with the planchette (the signature moment).
- Correct: a candle flares, the spirit smiles, one step closer to crossing over.
- Wrong: a candle flickers out, the spirit explains the answer (same kit explanation).
- Three rounds of 4 questions. The spirit crosses over in a glow at the end.
- Keyboard play: arrow keys move the planchette, Enter selects, letters can be typed directly.

## 5. Data flow and ownership

| Thing | Owner | Notes |
|---|---|---|
| Question pack format, validation, answer checking, difficulty, scoring, report | `/kit` | Apps never reimplement these |
| Generating packs | `/api/generate` | Claude, structured JSON output, then validatePack, one retry with the errors fed back |
| Storing packs and reports | `/api` + KV | Packs keyed by id, reports keyed by session id |
| Rendering and feel | each app | Uses kit UI tokens and narrator lines |

## 6. Showcase content
- **Hollowmere demo pack**: fractions, grade 5 to 6 (equivalent fractions, adding unlike denominators, fraction of a number, comparing fractions). Hand written and validated.
- **Séance demo pack**: science vocabulary (photosynthesis, habitats). Hand written and validated.
- **Live demo in the video**: a teacher types "the water cycle, grade 4" and plays it in both apps.

## 7. What "finished" means
- Every screen above exists and is reachable. No dead buttons.
- A first time player understands what to do within 20 seconds without reading anything outside the game.
- Works with keyboard and mouse. Subtitles on by default.
