# Design: Look Test

## Overview
A Vite + TypeScript + Three.js app in `/apps/hollowmere`. One scene, built from a hand written layout file, rendered through a postprocessing stack that gives the cel shaded look.

## Architecture
```
main.ts
 └─ Game
     ├─ Renderer        WebGLRenderer + EffectComposer
     ├─ SceneBuilder    reads street.layout.ts, places models, instancing
     ├─ AssetLoader     GLTFLoader + DRACO/meshopt, caches by key
     ├─ ToonMaterials   shared ramp texture, material factory, palette
     ├─ Sky             shader dome (clouds + moon)
     ├─ Atmosphere      fog, particles, lights
     ├─ PlayerController pointer lock FPS, capsule collision (three-mesh-bvh)
     ├─ EnemyPreview    skeleton with AnimationMixer
     ├─ Hud             HTML/CSS overlay
     └─ Debug           fps, draw calls, screenshot mode
```

## Key decisions

### Toon material conversion
On load, every mesh's material is replaced with `MeshToonMaterial`:
- `map` = the original KayKit atlas texture if present.
- `gradientMap` = a 3 pixel ramp texture (NearestFilter) built once and shared.
- If no texture, `color` = nearest surface palette token (light only tokens such as `moonlight` are skipped).
- Atlas remap (`render/atlasRemap.ts`): each kit in `kitRegistry.ts` names a remap table (`timber-wall`, `roof`, `stone`, `iron`, `pumpkin`, `lantern`, ...). In the shader every atlas texel snaps to the nearest source color of its table and becomes that entry's palette token: plaster and planks to stone-blue and mist, beams to night-navy (the dark wood tone), fences and iron to ink-night and night-navy. Entries can glow: jack o' lantern faces and lantern glass are emissive candle or pumpkin, so bloom picks them up. A per mesh override covers parts that share atlas colors with their kit (doors in a wall).
This one function is the main reason mixed packs look like one game.

### Outlines
`postprocessing` edge detection on depth and normals, ink color #0E0F14, 3 px at 1080p. Lines cover silhouettes and inner edges (overlaps and creases). Thickness scales with resolution. Inverted hull reserved for viewmodel and boss later.

### Postprocessing order
RenderPass → Outline (edge) → Bloom (luminance threshold so only lights glow) → Color grade (LUT or simple tint toward palette) → Vignette → Tone mapping.

### Sky
Inverted sphere, custom ShaderMaterial: 2 octave fbm noise clouds in two soft, partly see through mist bands (dusk-teal and stone-blue at night, leaning toward mist near the moon so their tops catch its light), a soft blend from the dusk-teal horizon band to the zenith, a moon disc with flat hard edged crater patches (mist, painted without the disc brightness) and a soft two part mist halo, a sun disc with a banded glow for sunrise, slow uv drift over time. The moon sits 26 degrees up at azimuth 4, inside the rooftop gap at the street end; the key light shares that direction so shadows stay short.

### Time of day
`render/timeOfDay.ts` holds one value, `timeOfDay` (0 night, 1 sunrise). Keys at 0, 0.6 (dawn) and 1 blend the sky colors, moon and sun, fog, hemisphere light and key light. Allocation free, so it can change every frame. Dev builds: hold T to scrub, Shift+T to go back.

### Fog
`THREE.FogExp2` in dusk-teal at night, density 0.034 so the street end (40 m) is about 84 percent faded and the far houses read as flat silhouettes. On top of it the toon shader adds a height fog layer in the same color (density 0.03 per meter at street level, thinning by 37 percent every 2.5 m up), so the far cobbles and doorsteps are about 95 percent mist while roofs keep their outlines. Moonlit mist: looking toward the moon, the fog color leans toward mist by `0.5 * max(dot(view, moon), 0)^8` (about 21 percent on a level view down the street), and the sky horizon band gets the same glow, so the far end glows pale teal and the houses melt into the sky behind them. Both fogs thin out and turn paler (mist) toward sunrise, and the moonlit glow fades with the moon (0.25 at dawn, 0 at sunrise).

### Outline distance fade
Silhouettes fade from 24 to 55 m. Small detail fades earlier (10 to 22 m): crease lines fade out and the depth threshold rises from 0.02 to 0.08, so pixel sized cobblestone gaps stop flickering while building edges stay. Ground detail fades earlier still (4 to 9 m): where a tap faces up (stone tops and bevels), crease lines fade and the depth threshold rises to 0.06, so cobble joints stop drawing dashes while curb steps and props keep their lines. The outline effect gets world up in view space from the camera every frame.

### Cobblestones and curbs
`level/cobbles.ts` builds the road in code from a seed: chunky stone blocks (0.56 to 0.84 m across the street, 0.32 m deep, 10 cm proud of an ink-night gap floor) in a running bond, and a row of long curb stones along each road edge, 3 cm above the sidewalk. Each block has a flat stone-blue top, a 32 degree mist bevel (under the crease angle, so no line inside a stone) and night-navy sides (the outline). One instanced mesh per stone kind, a material per face group.

### Lighting
- Key light: one directional light (`render/lighting.ts`). Moon in `moonlight` (#DCE8F5, pale blue-white) at 26 degrees at night, turning into the sun (#FFE3A3) at sunrise. One shadow map 2048. Each time the light moves, the orthographic shadow frustum is fitted to the play area box as seen from the light, and the biases follow the fit: normal bias 2 texels, depth bias 2 cm. Toon materials cast from front faces (`shadowSide = side`), so faces turned away from the light never test against their own depth.
- Shadow band: the toon shader keeps the light in shadow and instead tints the result 60% toward `night-navy`, thresholding the PCF result into a hard edge. Shadows are never pure black.
- Warm light only from lanterns and candles, in `candle` or `pumpkin`, so light pools contrast with the cool night. Point lights only for the 3 or 4 nearest lanterns (rest use emissive + bloom) to save performance. `render/lanternLights.ts` keeps a fixed pool of 4 pumpkin point lights (110 cd, 6.5 m range, decay 2) and moves them to the lanterns nearest the camera every frame. A light fades to zero before it hands over to the next lantern, so nothing pops, and the shader light count never changes.
- Wall pools (`DEFAULT_WALL_POOLS`, `WALL_POOL_UNIFORMS` in `render/lanternLights.ts`): on walls and props (every toon material that is neither ground nor character) the point lights are not drawn with their smooth falloff, which tinted whole facades tan out to about 5 m. In the point light loop each light's toon ramp step times its distance falloff is cut into two hard bands: a core out to 2.25 m from the light and a ring out to 3 m. With the light 1.85 m in front of the wall, that is a round pool about 1.3 m (core) and 2.4 m (ring) round the lantern; the jutting upper story is closer, so its pool is a little wider. The pool adds `pumpkin` times the surface color times 3 (core) or 1.3 (ring), the sum capped at the core value, so the wall is plain moonlit stone-blue and night-navy outside the pool, and pumpkins, wax and plaster right next to a lantern never burn out. A face turned from the lantern drops a ramp step and so a band. A handed over light dims its pool (by its intensity over full intensity) instead of shrinking it. Band edges are smoothed over about one pixel (`fwidth`). Characters and ground materials keep their own rules.
- Doorstep jack o' lanterns (`level/doorstepDressing.ts`): derived from every ground floor door entry, one beside the doorstep (side picked by position, switched if a lamp post or prop is in the way) and a plain pumpkin on the other side. Their carved face glows candle and their skin is warmed slightly (atlas remap `jack`). Each throws a small glow pool (1.4 m, 0.75 of a lantern pool) on the ground materials and the doorsteps, but no point light, so walls get no extra warm wash. The shader holds 32 pools; lantern pools come first.
- Wall bracket lanterns (`level/wallLanterns.ts`): the street lights are KayKit hanging lanterns (kit `lantern_bracket`, scale 0.6) on iron wall brackets, not lamp posts. `wallLanternAt` hangs one 1 m beside a ground floor door, its ring 2.8 m up and 0.62 m out from the leaning face, under the jutting story and over head height. The bracket is derived from every lantern entry: a plate flat on the face (tilted with the wall's lean), a level arm out past the ring, a diagonal brace and a knob, one instanced `ink-night` box mesh. Five lanterns alternate sides 8 to 11 m apart (the last in the fog past the street end), so a pool falls every 8 to 12 m. The light anchor (pool center, embers) is the middle of the lantern glass. The lantern's point light sits 1.2 m out toward the street and 0.4 m below the flame (`POINT_LIGHT_OFFSETS`): at the flame the wall 0.65 m behind would burn out and the lantern's own frame would light from inside.
- Flames sit inside the glass: `FLAME_BOUNDS` (SceneBuilder) holds, per light kit, the box of its glowing lantern glass (measured from the emissive atlas colors) or of its candle flames, and every `LIGHT_ANCHORS` entry sits in the middle half of it, never on or above the roof (tested). The KayKit lanterns have no flame mesh: the glowing glass is the flame. The KayKit triple candle (`candle_cluster`) has bare wicks, so each wick gets a small emissive `candle` flame (`kitCandleFlames`, glow 3, blooms) in the same instanced mesh as the sill candle flames, so no extra draw call. The candle cluster's point light sits 1.6 m over its flames (`CANDLE_LIGHT_LIFT`), about lantern height: at the flames it burned the wax out to a white blob that hid them.
- Lantern light and emissive glow are kept out of the moon shadow tint, so a pool inside a house's moon shadow stays warm.
- Character rim rule (`toonify(..., { character: true })`, define `HLK_CHARACTER`, `CHARACTER_LIGHT_UNIFORMS` in `render/toonMaterials.ts`): characters (the skeleton now, later enemies and ghosts) keep their own palette colors in a lantern pool. Their lantern diffuse light is swapped for a neutral lift: the albedo itself, scaled by the light's brightness and capped at 0.45 of the albedo, so bone stays bone and never reaches the bloom threshold. The warm light shows only as a thin flat `candle` rim where the surface turns more than 60 degrees from the view (1 - N·V past 0.5, full 0.06 later) on the sides facing a point light, faded in by that light's strength (0.4 to 1.5, so it ends with the pool). Moon key light, hard hemisphere, the 3 step ramp and the 60 % night-navy shadow band work as on every toon material; the lift and rim are added after the shadow tint, like lantern light. Ground pools win over the flag. The look test skeleton stands in the first wall lantern's pool (x 0.9, z 11, about 3.5 m from its point light) so the rule shows from the spawn.
- Ground light pools (`render/lightPools.ts`): ground materials (cobbles, curbs, sidewalk slabs) get a flat two band pumpkin pool under every lantern anchor instead of the point lights, so every lantern has a pool on the stones, near or far, and pools follow the lanterns if they move.
- Night levels: moon 0.7, hemisphere 0.45, so the street reads dark navy and the pools carry the light.
- Hemisphere light: dusk-teal sky, stone-blue ground at night.

### Windows and embers
- Window modules get a pane behind their opening (`level/windows.ts`). About 45 percent (picked by position, the same on every load) are candlelit; the rest are dark ink-night glass, so the sky never shows through.
- Window candles: every lit window with a sill gets a candle derived from its entry (like the doorstep pumpkins), so any layout gets them. It stands upright on the sill, in front of the glass and bars, 40 percent of the half width off the middle (side picked by position) so the middle bar never hides it. Mist wax (bone is for characters), warmed a little by its flame (emissive 0.2), and a small emissive candle flame on the wick (glow 3, blooms). Two instanced meshes for all candles, no shadows, no point lights and no pools, so the walls get no extra warm wash.
- Lit panes are dark glass with an emissive map of hard pumpkin bands rising from the candle (three bands plus a faint rest, generated in code), all under the bloom threshold, so the window bars read dark against the glow and the flame is the only part that blooms. Two lit pane meshes, one per candle side, so the glow always centers on its candle.
- Embers (`render/Embers.ts`): one Points draw, 22 per lantern, animated on the GPU (rise, drift, fade). They render after the normal pass, so they get no ink lines, and they bloom.

### Layout format
`street.layout.ts` exports an array of `{ kit: string, pos: [x,y,z], rotY: number, rotZ?: number, scale?: number }`. `rotZ` is a small tilt (at most 15 degrees) around the model's own Z axis, applied before `rotY`, so crooked walls can lean. `parseLayout` (`level/layout.ts`) validates every entry: known static kit key, finite numbers, inside the layout bounds. The kit key maps to a model path in `kitRegistry.ts`. This is the same format the AI level builder will use later, so we validate the idea early.

### Collision
Merge static collider meshes into one BVH. Player is a capsule (radius 0.35, height 1.7) with a simple sweep and slide.

### HUD
Plain HTML/CSS layered over the canvas, CSS variables for palette tokens, fonts loaded from Google Fonts.

## Testing
- Unit: palette lookup, ramp texture creation, layout parser.
- Property based (fast-check): for any random valid layout entry, the parser returns a placed object inside street bounds, and unknown kit keys are rejected.
- Manual: screenshot review against the art style checklist.
