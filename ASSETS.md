# Asset Credits and Licenses

Every third party or pre-existing asset in this project is listed here. Only CC0 or self made assets are allowed, because this repo is public and open source.

Status key: planned, downloaded, in game, cut

## 3D Models

| Asset | Pack | Author | Source | License | Status | Used for |
|---|---|---|---|---|---|---|
| Skeleton characters | KayKit Skeletons 1.1 (FREE) | Kay Lousberg | https://kaylousberg.itch.io/kaykit-skeletons | CC0 | in game | Main enemies (Skeleton_Minion, Skeleton_Warrior) and Rig_Medium movement and general clips. Skeleton_Minion is the walking enemy of Market Street, three actors in `apps/hollowmere/src/entities/SkeletonPool.ts` (clips Walking_A from Rig_Medium_MovementBasic, and Hit_A, Death_A, Spawn_Ground and Idle_A from Rig_Medium_General). The look test preview (`apps/hollowmere/src/entities/EnemyPreview.ts`, Idle_A) is no longer placed in the scene, and shares its toon setup with the pool in `characterModel.ts` |
| Character animations | KayKit Character Animations 1.1 | Kay Lousberg | https://kaylousberg.itch.io/kaykit-character-animations | CC0 | downloaded | Not in the kit registry yet. Optimized to assets/models, not committed until a character needs it |
| Halloween props | KayKit Halloween Bits 1.0 (FREE) | Kay Lousberg | https://kaylousberg.itch.io/halloween-bits | CC0 | downloaded | Pumpkins, grave mound, lanterns, candles. pumpkin_orange_jackolantern stands beside every street doorstep (apps/hollowmere/src/level/doorstepDressing.ts), with the atlas remap `jack`: glowing candle face, skin warmed from inside. lantern_hanging (kit key `lantern_bracket`) hangs from the iron wall brackets that light the street (apps/hollowmere/src/level/wallLanterns.ts); post_lantern (`lamp_post`) is no longer placed by a layout: since task 29 it is the street lamp of every zone, instanced by `apps/hollowmere/src/entities/StreetLamps.ts` at the positions in each zone world's `streetLamps` (4 in Market Street, 3 in the Graveyard Gate, 4 in the Crypt, 3 in the Bell Tower). It starts unlit (dark glass) and lights over 1 s when its zone is completed. No new model file: the registry entry and the optimized `.glb` are the ones already there |
| Town buildings and cobblestone | Fantasy Town Kit 2.0 | Kenney | https://kenney.nl/assets/fantasy-town-kit | CC0 | in game | Half timbered walls, roofs, overhangs, cobble road and curb, wall lantern. The road model is the sunken road base under the cobbles and the stacked sidewalk slabs; the cobblestones and curb stones on top are code-made (see Self made). The Hollowmere Lane houses use the plaster modules wall-detail-cross, wall-detail-diagonal, wall-detail-horizontal, wall-doorway-square, wall-window-glass and wall-window-shutters, remapped to night-navy beams on stone-blue plaster (atlas remap `half-timber`). Door planks, doorsteps, wall stones and shutter window bars are code-made boxes (apps/hollowmere/src/level/facadeDetails.ts). For the Bell Tower zone (`apps/hollowmere/src/level/belltower.layout.ts`) three stone modules are registered, all with the atlas remap `stone`: wall-arch-top (`tower_arch_top`, a half arch, 7.2 KB; two of them, one turned by 180 degrees, make a moonlit arch), pillar-stone (`tower_pillar`, 6.9 KB) and stairs-stone (`tower_stairs`, 7.0 KB, the stair heads where skeletons spawn) |
| Seasonal props | KayKit: Spooktober Seasonal Pack (Legacy) | Kay Lousberg | https://kaylousberg.itch.io/kaykit-spooktober | CC0 | planned | Extra spooky props |
| Town buildings | KayKit: City Builder Bits | Kay Lousberg | https://kaylousberg.itch.io/ | CC0 | planned | Haunted town streets |
| Gray box blocks | KayKit: Prototype Bits | Kay Lousberg | https://kaylousberg.itch.io/ | CC0 | planned | Level testing |
| Graveyard kit | Graveyard Kit 5.0 | Kenney | https://kenney.nl/assets/graveyard-kit | CC0 | in game | Gravestones, coffin, iron fences, crypt stonework. Seventeen models are registered in `apps/hollowmere/src/level/kitRegistry.ts`: gravestone-cross, gravestone-round, coffin, iron-fence, iron-fence-damaged and iron-fence-border-gate (the look test street), and for the Graveyard Gate zone (`apps/hollowmere/src/level/graveyard.layout.ts`) gravestone-broken (`grave_broken`), gravestone-wide (`grave_wide`), gravestone-bevel (`grave_bevel`), iron-fence-border-column (`fence_column`, the stone pillar at each side of the tall gate; iron gate and fence scaled up from iron-fence-border-gate and iron-fence) and trunk-long (`tree_trunk_long`, the bare trees: sections of it are stacked, tapered and leaned into crooked trees, atlas remap `wood` turns the bark night-navy), and for the Crypt zone (vaulted stone hall, atlas remap `stone` for all six): stone-wall (`crypt_wall`, 1 m wide and 0.725 m high at scale 1, scaled up in the layout), stone-wall-column (`crypt_wall_column`, the wall piece with a column), stone-wall-damaged (`crypt_wall_damaged`, the damaged wall piece), pillar-square (`crypt_pillar`, 0.35 m square, 1.15 m high), pillar-large (`crypt_pillar_large`, a slimmer pillar, 0.22 m wide, 1.125 m high) and altar-stone (`crypt_altar`, a stone altar slab). The rest of the kit stays in `assets/models/` (converted, not registered) |
| Zombies | Zombie Apocalypse Kit | Quaternius | https://quaternius.com/packs/zombieapocalypsekit.html | CC0 | planned | Zombie enemies |
| Bats and monsters | LowPoly Animated Monsters | Quaternius | https://quaternius.itch.io/lowpoly-animated-monsters | CC0 | planned | Bats, extras |

Packs are unzipped into `asset-packs/` (not committed) and converted with `npm run assets:optimize --workspace apps/hollowmere`. Only the 51 models listed in `apps/hollowmere/src/level/kitRegistry.ts` are committed under `assets/models/`. The game loads a model only when a level layout references its kit key. Registry total is 1.40 MB, and the first load stays far below the 15 MB budget. After changing the registry, run `npm run assets:measure --workspace apps/hollowmere` to regenerate the model bounds in `apps/hollowmere/src/level/kitBounds.ts`.

## Self made

| Asset | Made with | Status | Notes |
|---|---|---|---|
| Lantern Blaster and hand (weapon viewmodel) | Code (apps/hollowmere/src/entities/models/blasterModel.ts) | in game | Code built placeholder for a planned Blender model. Low poly cylinders, rings, boxes and a bone mitten merged into one mesh: candle and pumpkin brass, night-navy dark wood, glowing pumpkin glass chambers (emissive through a 2 texel generated mask), shared toon material with vertex colors, plus an ink inverted hull outline. No external files |
| Boss enemy | Blender | planned | Pumpkin headed giant |
| Sky, fog, VFX | Code (shaders) | planned | No external files |
| Answer burst, wrong split and skeleton smoke sprites (candy, smoke, flash) | Code (apps/hollowmere/src/entities/Vfx.ts) | in game | One pool of 256 instanced flat sprites in the overlay scene (the skeleton smoke puffs on collapse and reassembly are five bone and mist puffs from `puffSmoke`). The candy (bow tie wrapper), puffy smoke and eight point flash shapes are drawn by the fragment shader with an ink rim, colored from palette tokens. No texture files and no external files. The smoke is one shape that grows and fades, not a sprite flipbook |
| Skeleton bone heaps | Code (apps/hollowmere/src/entities/BoneHeaps.ts) | in game | One instanced mesh of 24 bones (4 piles of 6): a shaft with a knob at each end, merged into one geometry, bone colored shared toon material with the character rim. They fall and settle when a skeleton collapses and shrink away while it reassembles. No external files |
| Skeleton daze stars | Code (apps/hollowmere/src/entities/DazeStars.ts) | in game | One instanced mesh of 12 flat five point stars (4 skeletons of 3), candle colored with a larger ink star behind as the outline, in the overlay scene, facing the camera. No external files |
| Cobblestones and curb stones | Code (apps/hollowmere/src/level/cobbles.ts) | in game | Seeded low poly stone blocks (stone-blue top, mist bevel, night-navy sides) on an ink-night gap floor, two instanced meshes. No external files |
| Lantern light pools on the street | Code (toon shader, apps/hollowmere/src/render/lightPools.ts) | in game | Two band pumpkin pools under every lantern on the ground materials, plus smaller, softer glow pools round every jack o' lantern on the sidewalk, curbs, cobbles and doorsteps. No external files |
| Iron wall brackets for the street lanterns | Code (apps/hollowmere/src/level/wallLanterns.ts) | in game | Wall plate, level arm, diagonal brace and tip knob per lantern, ink-night unit boxes in one instanced mesh, tilted with each wall's lean. No external files |
| Window candles and pane glow | Code (apps/hollowmere/src/level/windows.ts) | in game | A candle on the sill of every lit window (mist wax, emissive candle flame, two instanced meshes) and a generated emissive map of hard pumpkin glow bands rising from the candle (128 px, two mirrored variants). No point lights. No external files |
| Mortimer's radio on the grave (Graveyard Gate) | Code (apps/hollowmere/src/level/radioProp.ts) | in game | A table radio built from boxes and cylinders: night-navy body, stone-blue front plate with ink-night speaker slots, a glowing candle dial, two pumpkin knobs and a bent antenna. Merged into one mesh per palette token (five draw calls), shared toon material. No external files |
| Rune altar (numeric keypad, portable altar) | Code (apps/hollowmere/src/entities/RuneAltar.ts) | in game | A small stone altar: stone-blue plinth and column, a night-navy panel leaning back 0.3 rad and two candle stubs, merged into one shared toon mesh with vertex colors. The panel carries a keypad face with 14 rune keys (0 to 9, "/", ".", space, enter) on one 512 x 512 canvas texture and a 512 x 156 slate display, both drawn at runtime from palette tokens and the HUD font (the lit key is pumpkin). Three draw calls. No texture files and no external files |
| Candle row (order puzzle) | Code (apps/hollowmere/src/entities/OrderCandles.ts) | in game | Up to 8 candles on a stone-blue shelf: unit cylinders for the mist wax (one instanced mesh) and unit spheres for the emissive candle flames (one instanced mesh, an unlit candle has flame scale 0), both on the shared toon material of the window sill candles. A parchment tag on the shelf front shows the candle number in a pumpkin disc and the item text, drawn at runtime from palette tokens and the HUD font into a second 2048 x 1024 sign atlas (8 slots of 512 x 256, instanced quads with a per instance UV). Four draw calls. No texture files and no external files |
| Spirit chains (match puzzle) | Code (apps/hollowmere/src/entities/MatchSpirits.ts) | in game | Up to 8 left and 8 right spirits in two rows: instances of the Answer_Wisp body geometry on its toon material, tinted mist (slime when bound, a candle to pumpkin pulse when selected). A numbered parchment label under each spirit is drawn with fillText on a third sign atlas canvas (2048 x 1024, 16 slots of 512 x 256, redrawn only when a question is shown). Chains are one instanced mesh of 64 unit boxes (up to 8 links per binding, every other link turned a quarter round) on a shared mist toon material with a faint candle glow. Three draw calls. No texture files and no external files |
| Crypt door slabs (order door, match door, exit door) | Code (apps/hollowmere/src/level/doorSlabs.ts, placed by crypt.layout.ts) | in game | A stone-blue frame (two jambs, lintel, threshold, dusk-teal rune plate) and a night-navy slab with three ink-night iron bands, stone-blue studs and a dusk-teal rune plate, built from boxes and cylinders. The frame and the slab are two groups with one merged mesh per palette token each (about 8 draw calls per door), so a station can move the slab alone when the door opens. Shared toon material. No external files |
| Bell Tower bells and timber beams | Code (apps/hollowmere/src/level/bells.ts, placed by belltower.layout.ts) | in game | Up to three bells (left, right, far). Each shell is a lathe geometry (28 segments) in stone-blue with two pumpkin trim rings and crown torus, and an ink-night hook, clapper rod and clapper. It hangs from a `pivot` group under a night-navy box timber beam. One merged mesh per palette token (3 draws per bell, 1 for the beam), shared toon material. No external files |
| Pumpkin Warden (composed in code from KayKit Skeleton_Warrior and pumpkin_orange_jackolantern) | Code (apps/hollowmere/src/entities/models/pumpkinWardenModel.ts, view in PumpkinWarden.ts) | in game | The boss of the Bell Tower. The Skeleton_Warrior body (skull, jaw, eyes and helmet left out, remap `skeleton`) with the jack o' lantern as a big head on the neck bone (own copy of the `jack` toon material with an equirect crack map of ink lines, 3 stages), a dusk-teal witch hat built from a cone and a brim, a scroll plane in the right hand (canvas texture, prompt drawn with fillText) and the idle, wind up and burst clips made in code from the Rig_Medium clips (right arm held out). Inverted hull outlines (ink, back faces, pushed out along smooth normals in view space) on the body and the head. It is a placeholder for a planned Blender model: the model module returns `root`, `head`, `scrollHand`, `shellMaterial`, `hulls` and `clips`, so a GLB can replace it without touching the game. No new external files |
| Pumpkin Warden seeds | Code (apps/hollowmere/src/entities/Seeds.ts) | in game | One instanced mesh of 12 flat ovals in pumpkin with an inside out ink rim in one geometry (vertex colors), drawn in the overlay scene. One draw call, none while no seed flies. No external files |
| Favicon | Hand written SVG (apps/hollowmere/favicon.svg, linked from index.html) | in game | Pumpkin in palette colors (night-navy, pumpkin, candle, slime, ink) |

## Concept art (reference only, not shipped in the game)

| Asset | File | Source | License | Status | Used for |
|---|---|---|---|---|---|
| Street concept | docs/concept/street.jpg | Supplied by the project owner (to confirm) | To confirm | reference | Art direction target (art-style.md) |
| Gameplay concept | docs/concept/gameplay.jpg | Supplied by the project owner (to confirm) | To confirm | reference | Art direction target (art-style.md) |

## Textures

| Asset | Source | License | Status |
|---|---|---|---|

## Audio

| Asset | Source | License | Status | Used for |
|---|---|---|---|---|
| `apps/hollowmere/public/audio/shoot-pop.ogg` | Kenney Interface Sounds 1.0 (https://kenney.nl/assets/interface-sounds), original `drop_001.ogg`. Replaces the earlier `shoot.ogg` (Impact Sounds `impactMetal_light_000.ogg`), which sounded too hard | CC0 | in game | Lantern Blaster shot (every accepted shot): a soft pop at 0.4 volume with a random pitch of 0.9 to 1.1 |
| `apps/hollowmere/public/audio/hit.ogg` | Kenney Impact Sounds 1.0 (https://kenney.nl/assets/impact-sounds), original `impactPunch_medium_000.ogg` | CC0 | in game | Blaster hit on a skeleton |
| `apps/hollowmere/public/audio/correct.ogg` | Kenney Interface Sounds 1.0 (https://kenney.nl/assets/interface-sounds), original `confirmation_002.ogg` | CC0 | in game | Correct answer |
| `apps/hollowmere/public/audio/wrong.ogg` | Kenney Interface Sounds 1.0 (https://kenney.nl/assets/interface-sounds), original `error_001.ogg` | CC0 | in game | Wrong answer |
| `apps/hollowmere/public/audio/wax-loss.ogg` | Kenney Impact Sounds 1.0 (https://kenney.nl/assets/impact-sounds), original `impactSoft_heavy_000.ogg` | CC0 | in game | Candle wax loss (skeleton contact, boss seed or wrong answer) |
| `apps/hollowmere/public/audio/relight.ogg` | Kenney Interface Sounds 1.0 (https://kenney.nl/assets/interface-sounds), original `maximize_004.ogg` | CC0 | in game | Candle relight after wax reaches 0 |
| `apps/hollowmere/public/audio/bone-collapse.ogg` | Kenney Impact Sounds 1.0 (https://kenney.nl/assets/impact-sounds), original `impactWood_heavy_000.ogg` | CC0 | in game | Skeletons collapsing into a bone pile on a correct answer (bone reassemble has no sound yet) |
| `apps/hollowmere/public/audio/boss-crack.ogg` | Kenney Impact Sounds 1.0 (https://kenney.nl/assets/impact-sounds), original `impactBell_heavy_000.ogg` | CC0 | in game | Pumpkin Warden shell cracking (Bell Tower) |
| `apps/hollowmere/public/audio/zone-complete.ogg` | Kenney Music Jingles, Steel jingles (https://kenney.nl/assets/music-jingles), original `jingles_STEEL00.ogg` | CC0 | in game | Zone completed, street lamps light |
| `apps/hollowmere/public/audio/victory.ogg` | Kenney Music Jingles, Hit jingles (https://kenney.nl/assets/music-jingles), original `jingles_HIT00.ogg` | CC0 | in game | Pumpkin Warden defeated, sunrise |
| `apps/hollowmere/public/audio/radio-crackle.ogg` | Kenney Interface Sounds 1.0 (https://kenney.nl/assets/interface-sounds), original `glitch_001.ogg` | CC0 | in game | Short radio crackle under each Mortimer subtitle line (0.25 volume). Not loaded or played while a Licensed_Voice is logged (see Narrator voice), kept for a build without one |
| `apps/hollowmere/public/audio/night-ambient.wav` | Self made for this project: 8 s of low pass filtered noise (wind) and a quiet 55 Hz drone, synthesized with a throwaway Node script and made to loop without a seam | Project code license (no third party material) | in game | Looping night ambient track, played at 0.35 volume under the sound effects |

The eleven Kenney files total 109 KB, copied unchanged from `sound-packs/` (not committed); the ambient loop is 250 KB. Both are far inside the 15 MB first load budget. `apps/hollowmere/src/audio/AudioBus.ts` plays the ten cues of `src/rules/soundCues.ts`, the ambient loop and the radio crackle (`narratorLine()`, once per subtitle line, only while no Licensed_Voice is logged). A Licensed_Voice is logged in the `## Narrator voice` section of this file (service, public use license, files), and a test keeps `LICENSED_VOICE` in `soundCues.ts` in step with this file. With a Licensed_Voice logged the radio crackle is switched off (the file stays in the repo, but is neither loaded nor played). Vite serves `/assets` as its public folder, so the files are imported as assets from `public/audio` and bundled with hashed names.

## Narrator voice

| Service | Plan and license | Used for | Where |
|---|---|---|---|
| ElevenLabs text to speech (https://elevenlabs.io), model `eleven_flash_v2_5`, voice from `ELEVENLABS_VOICE_MORTIMER`, MP3 44.1 kHz 64 kbps | Starter plan, which includes a commercial license (https://elevenlabs.io/pricing). Terms: https://elevenlabs.io/terms-of-use. Keep the plan active for as long as the clips are used. | Mortimer's live voice in Hollowmere: the question with its intro ("First question.", "Next question.", "Final question."), "That's right!" and "Not quite. The right answer is ...". The other narrator lines stay subtitles only | Called only by `POST /api/tts` (`api/_lib/ttsHandler.ts`) on the server. The key never reaches the browser. Each unique line is made once and kept in the Neon table `tts_cache`. No audio file is committed |

## Fonts

| Font | Source | License | Used for |
|---|---|---|---|
| Special Elite | Google Fonts (loaded from fonts.googleapis.com in apps/hollowmere/index.html) | Apache 2.0 | Orders and narrator text. In game: HUD orders box |
| Barlow Condensed (800) | Google Fonts (loaded from fonts.googleapis.com in apps/hollowmere/index.html) | OFL | Bold condensed sans for HUD numbers and tag labels. In game: HUD |
| Creepster | Google Fonts (loaded from fonts.googleapis.com in apps/hollowmere/index.html) | OFL | Big titles only. In game: the "HAUNTED HOMEWORK" line on the loading and error screens |

## Content

| Asset | Source | License | Used for |
|---|---|---|---|
| Showcase pack "Fractions" | kit/src/content/showcase-fractions.json, hand written for this project. Topics follow OpenStax Prealgebra 2e, chapter 4 (https://openstax.org/details/books/prealgebra-2e) | Project code license for the wording. Source book CC BY 4.0, cited in the pack's `sources` | Built in demo pack for Hollowmere (loaded when the URL has no `?pack=`) |
| Bundled pack "The Solar System" | kit/src/content/solar-system.json, hand written for this project. Facts checked against NASA Science: Planets (https://science.nasa.gov/solar-system/planets/), Earth, Venus, Mars and Jupiter facts pages (all under https://science.nasa.gov/), each cited in the pack's `sources` | Project code license for the wording. NASA content is generally not under copyright in the United States (NASA media usage guidelines). Only facts are used, no NASA images or text are copied | Lesson picker pack, loaded with `?pack=solar-system` |
| Bundled pack "Ancient Egypt" | kit/src/content/ancient-egypt.json, hand written for this project. Facts checked against OpenStax World History Volume 1, section 3.3 Ancient Egypt (https://openstax.org/books/world-history-volume-1/pages/3-3-ancient-egypt) | Project code license for the wording. Source book CC BY 4.0, cited in the pack's `sources`. No figures from the book are used (some are NC-SA) | Lesson picker pack, loaded with `?pack=ancient-egypt` |

## Third party libraries added for the Lesson Studio backend
Installed with npm, not copied into the repo. Their licenses allow this open source use.

| Library | Version | License | Used for |
|---|---|---|---|
| qrcode-generator | 2.0.4 | MIT | The QR code on the Studio share screen, made in the browser |
| @anthropic-ai/sdk | 1.14.0 | Apache-2.0 | Calling Claude from `/api/generate` |
| @neondatabase/serverless | 1.2.1 | MIT | Reading and writing packs in Neon Postgres |
| esbuild | 0.28.2 | MIT | Bundling the API routes into plain JavaScript (dev dependency) |

## Pre-existing code
None. All code was written during the Kiroween 2026 submission period (from October 30, 2026).
