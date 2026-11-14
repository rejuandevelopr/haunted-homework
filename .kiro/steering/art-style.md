---
inclusion: always
---

# Art Style Rules

Every visual task must follow these rules. If a request conflicts with them, ask before breaking one.

## Look in one sentence
A hand inked Halloween cartoon: flat cel shading, bold black outlines, a cool painted night sky broken up by warm lantern light, chunky low poly shapes, and comic book VFX.

## Rendering (non negotiable)
- All models use ONE shared toon material: `MeshToonMaterial` with a 3 step gradient map (shadow, mid, light). Never ship the original pack materials.
- Original KayKit gradient atlas textures may be kept as the color map, but lighting always goes through the toon ramp.
- Outlines: screen space edge pass (depth plus normals), black, 3px at 1080p, on silhouettes and inner edges. Inverted hull outlines only on the weapon viewmodel and the boss.
- No PBR, no metalness, no realistic reflections.
- Lighting:
  - Key light: the moon, one cool directional light in `moonlight` (pale lavender-white).
  - Warm light only from lanterns and candles (`candle`, `pumpkin`), so light pools stand out against the cool night.
  - Ambient: hemisphere light, night-purple sky, dusk-plum ground.
  - Shadows: one directional shadow map from the moon, soft but stylized.

## Palette (use these tokens, nothing else)
| Token | Hex | Use |
|---|---|---|
| night-deep | #1E1430 | darkest shadows, sky top |
| night-purple | #3B2558 | sky, far buildings |
| dusk-plum | #6B3E6E | mid shadows |
| pumpkin | #F28C28 | lanterns, pickups, UI accent |
| candle | #FFD27A | light pools, highlights |
| bone | #EDE3CF | skeletons, UI text |
| moonlight | #DCD4F2 | moon key light only, never a surface color |
| slime | #8BD448 | health, magic, ghosts |
| blood-candy | #D9344A | danger, damage, UI warnings |
| ink | #141014 | outlines, UI strokes |

## Sky and atmosphere
- Sky is a custom shader dome: layered noise clouds in night-purple and dusk-plum, a big pale moon, slow drift. Not a photo, not an HDRI.
- Height fog in night-purple that fades distant buildings.
- Floating particles everywhere: embers, leaves, small bats in the far sky.

## VFX
- Comic style puffy smoke (sprite flipbooks with outlines), flat flame sprites, candy and bone burst on enemy death.
- Hit feedback: white flash on the enemy, small screen shake, hit marker.
- No realistic blood. Ever.

## HUD and UI
- Fonts: "Special Elite" for orders and narrator text, a bold condensed sans for numbers, "Creepster" only for big titles.
- Badge style circular icons with thick ink outlines, like the reference health badge.
- Health bar has funny state labels (for example "FRESHLY BURIED", "MOSTLY BONES", "ONE FOOT IN THE GRAVE").
- Orders box top left, enemy counter top center, ammo bottom right, abilities bottom center.

## Composition rules
- Every street needs a light pool every 8 to 12 meters (lantern or candle cluster).
- Never leave an empty floor area larger than 4 by 4 meters: add props (crates, graves, pumpkins, fences, debris).
- Silhouettes first: the player must read enemies instantly against the background.
