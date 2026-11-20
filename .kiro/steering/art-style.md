---
inclusion: always
---

# Art Style Rules: Haunted Homework

Every visual task must follow these rules. If a request conflicts with them, ask before breaking one.

## Art direction: "Moonlit blue and pumpkin"
A hand inked Halloween cartoon: flat cel shading, bold black outlines, a cool blue and teal moonlit night broken up by warm pumpkin and candle light, chunky low poly shapes, and comic book VFX.

## Reference look
These two images are the main visual target (the other screens are listed under Concept references). When a screenshot and a reference disagree, match the reference.

| Street (environment) | Gameplay (HUD, ghosts, weapon) |
|---|---|
| ![Street reference](../../docs/concept/street.jpg) | ![Gameplay reference](../../docs/concept/gameplay.jpg) |
| `docs/concept/street.jpg` | `docs/concept/gameplay.jpg` |

What to match:
- **Crooked timber houses**: half timbered walls with dark beams, leaning and overhanging the street as they rise, so the upper floors close in over the player. Shutters, small paned windows, wooden doors with steps.
- **Large outlined cobblestones**: big, chunky stones, each one with its own ink outline, in stone-blue with mist highlights. A raised curb runs along each side.
- **Warm light pools**: iron bracket lanterns on the walls throw pumpkin and candle colored pools onto walls and stones. Window candles glow on sills. Jack o' lanterns sit at doorsteps.
- **Moon framed at the street end**: a big pale moon with a soft halo, centered in the gap between the rooftops at the far end of the street.
- **Distance fog**: the far end of the street fades into teal mist, so far buildings read as flat silhouettes.
- **Small glowing green ghosts**: cute slime green wisps with simple faces, floating at chest height, each holding a small lantern sign with an answer.
- **Parchment question scroll**: a curled parchment scroll at the top center with the question in dark ink.
- **Candle health bar**: a melting candle and heart badge at the bottom left, a red bar, and a funny state label on a parchment tag ("STEADY FLAME").
- **Flame streak meter**: a flame badge with a small ghost at the bottom center, a parchment "STREAK" label and an orange fill bar.
- **Brass lantern blaster**: the first person weapon, bottom right. Brass and riveted wood with glowing orange glass chambers, held in a cartoon hand.

## Concept references
Every image in `docs/concept/` and the screen or spec it targets. They are 1920 px wide JPGs under 400 KB each. Full size originals are not in the repo.

| Image | Targets | Take from it |
|---|---|---|
| `street.jpg` | Environment: Hollowmere Lane look test (`.kiro/specs/look-test`), all street zones | Houses, cobbles, light pools, moon, fog (see What to match above) |
| `gameplay.jpg` | Core loop and HUD: Zone 2 Market Street, HUD spec | Ghosts with lantern signs, question parchment, candle health, streak meter, blaster |
| `title.jpg` | Hollowmere Title screen | Logo, "Tonight in Hollowmere" parchment tag, Play and Settings as wooden plank buttons, street behind. The logo text is "HAUNTED HOMEWORK" (the image shows the old name) |
| `zone1-graveyard.jpg` | Zone 1 Graveyard Gate (tutorial) | Iron gate and fence, bare trees, Mortimer's radio and subtitle bar, a question with 4 wisps |
| `zone3-crypt.jpg` | Zone 3 The Crypt | Candle row (`order`), stone keypad altar (`numeric`), chained spirit pairs (`match`) |
| `zone4-boss.jpg` | Zone 4 Bell Tower boss, The Pumpkin Warden | Boss health bar at top center, step scroll in the boss's hand, bells, moonlit arches |
| `dawn.jpg` | Sunrise ending, `timeOfDay` 1 (the hero shot) | Warm sky, sun glow low at the street end, candy and confetti burst, lit windows and lanterns, "VICTORY!" |
| `results.jpg` | Hollowmere Results screen (and the shared report component) | Parchment report, 3 stars, score, accuracy, longest streak, skills with Mastered, Practising, Needs help, three wooden buttons |
| `seance.jpg` | The Séance Tutor main screen | spirit board, planchette, spirit portrait, question parchment top right, candle lives, answer plates in the four corners |
| `studio-create.jpg` | Lesson Studio, Create screen | Topic, grade and subject fields, parchment notes box, orange "Summon the questions" button |
| `studio-review.jpg` | Lesson Studio, Review screen (and the Share buttons) | Question cards with the correct answer marked, Medium and Validated badges, Edit and Regenerate, Launch Game and QR panel |

How to use them:
- **Colors come from the palette, not the image.** The concept images show brown timber, purple candy wrappers and a few other colors that the palette bans for surfaces. Take layout, shapes, mood and lighting from the image and the colors from the tokens above. In the world, beams use the dark wood tone (night-navy).
- **Shape markers still apply.** The wisp signs in `zone1-graveyard.jpg` show only the answer. The circle, square, triangle or diamond marker from game-design.md is required on top.
- **Ignore mock artifacts.** `seance.jpg` has a red health bar behind the "Lives" tag and the words "answer" on two plates. Lives are only the three candles, and plates show just the option text. Footer text such as "Version 1.2" and "Hollowmere Studio © 2026" is placeholder.
- **Studio sidebar and account icons are decoration only.** The Dashboard, My Lessons, Activity Reports and Settings sidebar, and the globe, settings and account icons in the header of `studio-create.jpg` and `studio-review.jpg`, are for looks. There are no accounts in v1 (product.md): they do nothing and have no pages behind them. Mark them as non interactive (no links, `aria-hidden`), or leave them out. The real screens are the ones in game-design.md.
- **The Create screen also needs "number of questions"** (8, 12, 16 per game-design.md). The concept does not show it.

## Rendering (non negotiable)
- All models use ONE shared toon material: `MeshToonMaterial` with a 3 step gradient map (shadow, mid, light). Never ship the original pack materials.
- Original KayKit gradient atlas textures may be kept as the color map, but lighting always goes through the toon ramp.
- Outlines: screen space edge pass (depth plus normals), black, 3px at 1080p, on silhouettes and inner edges. Inverted hull outlines only on the weapon viewmodel and the boss.
- No PBR, no metalness, no realistic reflections.
- Lighting:
  - Key light: one directional light. At night it is the moon in `moonlight` (pale blue-white). Toward sunrise it turns into the sun (see Time of day).
  - Warm light only from lanterns and candles (`candle`, `pumpkin`), so light pools stand out against the cool night.
  - Ambient: hemisphere light, dusk-teal sky, stone-blue ground at night.
  - Shadows: one directional shadow map from the key light, fitted to the play area, with no shadow acne. Shadows are never pure black: a shadowed surface keeps its toon lighting and leans 60% toward `night-navy`, with a hard edge, so it reads as one flat toon shadow band.
  - The moon sits about 26 degrees up, high enough that shadows stay short (about twice the caster's height).

## Palette (use these tokens, nothing else)
Rule: the scene is cool blue and teal. Only pumpkin, candle and slime are warm or bright. No purple surfaces.

| Token | Hex | Use |
|---|---|---|
| ink-night | #0B1424 | darkest shadows, deep corners, fallback background |
| night-navy | #142640 | night sky, shadowed walls, far buildings |
| dusk-teal | #1F4A5C | fog, horizon band, clouds, mid shadows |
| stone-blue | #4A5A6E | cobblestones, plaster walls, roofs, the ground |
| mist | #9FB3C8 | moon disc and halo, lit stone edges, cloud tops |
| moonlight | #DCE8F5 | moon key light only, never a surface color |
| bone | #EDE3CF | skeletons, UI text, parchment |
| pumpkin | #F28C28 | lanterns, jack o' lanterns, pickups, UI accent |
| candle | #FFD27A | light pools, window candles, highlights |
| slime | #8BD448 | ghosts, health, magic |
| blood-candy | #D9344A | danger, damage, UI warnings |
| ink | #0E0F14 | outlines, UI strokes |

Bone and blood-candy are for characters and UI, not for the environment.

## Sky and atmosphere
- Sky is a custom shader dome: layered noise clouds in dusk-teal and stone-blue, a big pale moon with a mist halo, slow drift. Not a photo, not an HDRI.
- Height fog in dusk-teal that fades distant buildings.
- Floating particles everywhere: embers, leaves, small bats in the far sky.

## Time of day
The night slowly turns into sunrise as the player progresses (see game-design.md, Time of day). In code it is one value, `timeOfDay`: 0 is night, 1 is sunrise. It blends the sky, the fog, the hemisphere light and the key light. In dev builds, hold T to scrub it toward sunrise and Shift+T to scrub back.

These colors are for the sky dome and lights only, never for surfaces:

| Token | Hex | Use |
|---|---|---|
| dawn-sky | #3A6EA5 | sky top at dawn |
| dawn-horizon | #F2A65A | horizon band and sun glow at dawn and sunrise |
| sun | #FFE3A3 | sun disc and sun key light |
| day-sky | #7FB8E6 | sky top at sunrise |

| timeOfDay | Sky top | Horizon | Fog | Key light |
|---|---|---|---|---|
| 0 (night) | night-navy | dusk-teal | dusk-teal, thick | moon, `moonlight` |
| 0.6 (dawn) | dawn-sky | dawn-horizon | stone-blue | moon, weaker, sun glow below the horizon |
| 1 (sunrise) | day-sky | dawn-horizon | mist, thin | sun, `sun`, low over the street end |

- The moon sinks and fades out as the sun rises at the street end, left of the moon.
- Lanterns and candles keep their warm color at every time of day.

## VFX
- Comic style puffy smoke (sprite flipbooks with outlines), flat flame sprites, candy and bone burst on enemy death.
- Hit feedback: white flash on the enemy, small screen shake, hit marker.
- No realistic blood. Ever.

## HUD and UI
- Fonts: "Special Elite" for orders and narrator text, a bold condensed sans for numbers, "Creepster" only for big titles.
- Badge style circular icons with thick ink outlines, like the reference health badge.
- Labels sit on small parchment tags in bone with ink text, like the reference.
- Health bar has funny state labels (for example "BURNING BRIGHT", "STEADY FLAME", "FLICKERING", "ONE LAST SPARK").
- Layout (matches game-design.md and the gameplay reference): orders box top left, question parchment top center, candle health bottom left, flame streak meter bottom center, score bottom right.

## Composition rules
- Every street needs a light pool every 8 to 12 meters (lantern or candle cluster).
- Never leave an empty floor area larger than 4 by 4 meters: add props (crates, graves, pumpkins, fences, debris).
- Silhouettes first: the player must read enemies instantly against the background. Slime ghosts against the blue night do this by color and glow.
