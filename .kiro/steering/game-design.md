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
 Neon Postgres (packId)  ->  share link + QR code
          |
          +------------------------+
          v                        v
 [ Hollowmere ]            [ The Séance Tutor ]
 3D FPS                    2D spirit board
          |                        |
          +---- kit session -------+
                     |
                     v
            [ Learning report ]  shareable link for the teacher
```

Every app loads a pack by id: `?pack=<packId>`. With no pack id, apps load the built in showcase pack. In Hollowmere, `?pack=<name>` also loads a bundled lesson (`showcase-fractions`, `solar-system`, `ancient-egypt`), which needs no network. A saved pack id is 10 letters and digits and never has a hyphen, so it cannot equal a bundled name.

## 2. Lesson Studio (`/studio/`, a second page of the Hollowmere app)

There is no separate landing page: `/` is the game. A teacher reaches the Studio from the lesson picker (title screen, "Choose a lesson", "Make your own lesson"). The Studio page loads no Three.js.

### Screens
1. **Create**: fields: topic (required), grade band (dropdown 3-4, 5-6, 7-8), questions (dropdown 8 to 15), source title and https link (both required: the book or page the facts come from), paste notes (optional, max 4,000 characters). There is no subject field: the model picks it. The button "Summon the questions" stays inactive, and says why, until the form passes the same checks the API makes.
2. **Generating**: themed loading (candles lighting one by one) with one honest status line, "Writing questions". The API is a single request, so there are no separate steps. Three status lines would need streaming. Under 30 seconds target, 60 seconds at most.
3. **Review**: list of questions as cards. Each card shows type, difficulty, the correct answer marked by a shape and the words "Correct answer", explanation, the reasons the wrong answers are wrong (folded away), and a "Validated" badge. The teacher can delete a question, but never below 8 questions or below two difficulty levels. Edit and Regenerate are not built (after v1). Sources are listed at the bottom. "Save and share" is in the summary panel.
4. **Share**: "Play now" (and "Play in Séance Tutor" once that app exists and `VITE_SEANCE_URL` is set), a link with a copy button, and a QR code for classrooms, drawn in the browser.
5. **Report view** (`/report/<sessionId>`): planned, not built. It shows what a student mastered and what to revise. Copy as text button. Nothing stores reports yet.

## 3. Hollowmere (`/apps/hollowmere`, flagship)

### Fantasy
You are the night watch of Hollowmere, a cursed town where ghosts feed on wrong answers. Each correct answer frees a ghost and relights the town.

### Screens
1. **Title**: haunted street fly through, logo "HAUNTED HOMEWORK", subtitle "Tonight in Hollowmere: Fractions" (the pack title fills the part after the colon), "Play", "Choose a lesson", "Settings". "Choose a lesson" opens the lesson picker: the three bundled lessons (title, subject, grade, number of questions, the loaded one marked "Playing now"), a "Make your own lesson" link to `/studio/` and "Back". If a shared lesson (`?pack=<id>`) cannot be loaded, the game starts the demo lesson with the picker open and one friendly line; the technical details go to the console only.
2. **Onboarding** (skippable, 30 seconds, playable): narrator teaches move, aim, shoot the ghost with the right answer.
3. **Level** (one level, four zones). 10 correct answers finish the level, about 5 to 8 minutes without wrong answers.
4. **Pause / settings**: mouse sensitivity, volume, subtitles, "relaxed mode" (no timer, no damage), high contrast answer signs, and "Restart level", which asks for confirmation and starts a new session at Zone 1.
5. **Results**: score, accuracy, longest streak, stars (1 to 3), skill report, buttons "Play again", "Share report" and "Try Séance Tutor". "Share report" copies the text report for now and becomes a shareable link once `/api` exists. "Try Séance Tutor" is hidden until the Séance Tutor app exists.

### The level: Hollowmere Lane
| Zone | Place | Teaches | Goal and content |
|---|---|---|---|
| 1 | Graveyard Gate | Tutorial | 2 correct multiple choice answers, easy questions, ghosts drift slowly, no damage, no skeletons |
| 2 | Market Street | Core loop | 3 correct answers, multiple choice preferred, answer ghosts plus up to 3 skeletons |
| 3 | The Crypt | Puzzle locks | Three puzzle stations: an `order` door, a `match` door and a `numeric` altar. Any 2 solved open the exit to the Bell Tower. Up to 2 skeletons |
| 4 | Bell Tower | Boss | The Pumpkin Warden: 3 phases, each broken by one correct answer. Up to 2 skeletons |

Each zone asks the kit session for its preferred question types and gets any type when none of those are left. When every question of the pack has been asked, a new round starts, so short packs still fill the level.

### Time of day: night to sunrise
The level starts at deep night and ends at sunrise, so the player sees their progress in the sky. One value, `timeOfDay` (0 night, 1 sunrise), drives the sky, fog and lights (colors and keys in art-style.md, Time of day).

| Moment | timeOfDay | Look |
|---|---|---|
| Zone 1 start (Graveyard Gate) | 0 | Deep night, moon framed at the street end, thick teal fog |
| Zone 2 start (Market Street) | 0.2 | Night |
| Zone 3 start (The Crypt) | 0.5 | Late night, the moon starts to sink |
| Zone 4 start (Bell Tower) | 0.7 | Dawn: blue sky, orange glow on the horizon |
| Pumpkin Warden defeated | 1 | Sunrise over the street end, the last step blended in over 3 seconds (the hero shot) |

- Every correct answer that counts toward a zone goal adds 0.1 to `timeOfDay`. Boss phases count the same way, with no separate boss rule. Correct answers beyond a zone goal add nothing. The 10 counted answers take the night from 0 to 1.
- Wrong answers never move it back, and a candle out never changes it. Only "Restart level" or "Play again" sets it back to 0.
- Street lamps start unlit in each zone and light when that zone is completed. They stay lit for the rest of the run.
- Wall lanterns, window candles and jack o' lanterns stay lit at every time of day.
- Debug: in dev builds, hold T to scrub toward sunrise, Shift+T to scrub back.

### Core loop (Zone 2)
1. The question appears on a big floating parchment above the street and in the HUD.
2. 3 to 5 **Answer Wisps** float in, each carrying a lantern sign with one option. Signs also have a shape marker (circle, square, triangle, diamond) so color is never the only cue.
3. Player shoots the wisp with the correct answer using the **Lantern Blaster**.
   - **Correct**: the wisp bursts into light and candy, streak goes up, nearby skeletons collapse, the narrator cheers.
   - **Wrong**: the wisp turns red and splits into two, the narrator roasts, then the **explanation card** appears with the distractor reason. The card stays until the player presses a key or clicks, and cannot be dismissed in the first 1.5 seconds. While it is shown the world runs at 20% speed, or at normal speed in relaxed mode.
4. **Skeletons** walk toward the player as gentle pressure in Market Street, The Crypt and the Bell Tower, never in the Graveyard Gate. A blaster hit knocks a skeleton back and dazes it for 2 seconds, but never defeats it. A correct answer collapses every skeleton within 10 meters into a comic bone pile that reassembles after 5 seconds. Skeletons deal small damage on contact and are cleared when a zone is completed. In relaxed mode they do not exist.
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
- At 0 the player does not die. The screen dims for a moment, the candle relights to 50 wax, the streak resets and Mortimer says a kind line. The player stays in place with the same question, zone progress and score. No zone restart and no game over screens for kids.

### Boss: the Pumpkin Warden
- Stands at the top of the Bell Tower holding a scroll that shows the current question.
- Three phases. Each phase is broken by one correct answer to an independent pack question of any type. A correct answer cracks the pumpkin shell. A wrong answer makes him throw slow, dodgeable seeds, the phase stays, and the normal comeback rule applies.
- After phase 3 he bursts into candy and the whole town lights up (the hero shot for the video).

### HUD
Top left: orders box (zone goal). Top center: question parchment. Bottom left: candle health with a funny state label. Bottom center: streak meter. Bottom right: score. Subtitles above the bottom center.

### Narrator: Mortimer the Radio Ghost
- Lives in an old radio on the player's belt. Dry, sarcastic, secretly proud of you.
- Every wrong answer line is followed by the explanation. The roast never replaces the teaching.
- All lines are subtitled, with subtitles on by default. Voice is used only through a TTS service whose public use license is logged in `ASSETS.md`. Without one, each subtitle plays a short radio crackle.

## 4. The Séance Tutor (`/apps/seance`, small 2D app)

### Fantasy
You sit at a candle lit table. A spirit wants to cross over but needs your help answering its questions.

### Screens
1. **Title**: the board fades in, "Begin the séance".
2. **Séance**: spirit board in the center, spirit portrait top (changes per round), three candles as lives.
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
| Storing and loading packs | `/api` + Neon Postgres | Table `packs`, keyed by a 10 character id. A pack never changes after it is saved. Reports are not stored yet. |
| Limits and privacy | `/api` | 5 generations and 20 saves per client per hour, plus a daily cap (`GENERATE_DAILY_CAP`, 0 turns generation off). A client is a salted hash of the IP, never the IP. No accounts, no student data. |
| Rendering and feel | each app | Uses kit UI tokens and narrator lines |

## 6. Showcase content
- **Hollowmere demo pack**: fractions, grade 5 to 6 (equivalent fractions, adding unlike denominators, fraction of a number, comparing fractions). Hand written and validated.
- **Bundled lessons** (Hollowmere lesson picker): Fractions (the demo pack above), The Solar System and Ancient Egypt, 12 questions each, with sources cited from NASA and OpenStax. Hand written and validated.
- **Séance demo pack**: science vocabulary (photosynthesis, habitats). Hand written and validated.
- **Live demo in the video**: a teacher types "the water cycle, grade 4" and plays it in both apps.

## 7. What "finished" means
- Every screen above exists and is reachable, except the ones marked planned (the report view). No dead buttons.
- A first time player understands what to do within 20 seconds without reading anything outside the game.
- Works with keyboard and mouse. Subtitles on by default.
