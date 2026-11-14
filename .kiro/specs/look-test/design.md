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
This one function is the main reason mixed packs look like one game.

### Outlines
`postprocessing` edge detection on depth and normals, ink color #0E0F14, 3 px at 1080p. Lines cover silhouettes and inner edges (overlaps and creases). Thickness scales with resolution. Inverted hull reserved for viewmodel and boss later.

### Postprocessing order
RenderPass → Outline (edge) → Bloom (luminance threshold so only lights glow) → Color grade (LUT or simple tint toward palette) → Vignette → Tone mapping.

### Sky
Inverted sphere, custom ShaderMaterial: 2 octave fbm noise clouds stepped into 3 bands (posterized to match the toon look), a moon disc with a soft halo, a sun disc with a banded glow for sunrise, slow uv drift over time.

### Time of day
`render/timeOfDay.ts` holds one value, `timeOfDay` (0 night, 1 sunrise). Keys at 0, 0.6 (dawn) and 1 blend the sky colors, moon and sun, fog, hemisphere light and key light. Allocation free, so it can change every frame. Dev builds: hold T to scrub, Shift+T to go back.

### Fog
`THREE.FogExp2` in dusk-teal at night, density 0.0275 so the street end (40 m) is about 70 percent faded. Thinner and paler (mist) toward sunrise.

### Lighting
- Key light: one directional light (`render/lighting.ts`). Moon in `moonlight` (#DCE8F5, pale blue-white) at 26 degrees at night, turning into the sun (#FFE3A3) at sunrise. One shadow map 2048. Each time the light moves, the orthographic shadow frustum is fitted to the play area box as seen from the light, and the biases follow the fit: normal bias 2 texels, depth bias 2 cm. Toon materials cast from front faces (`shadowSide = side`), so faces turned away from the light never test against their own depth.
- Shadow band: the toon shader keeps the light in shadow and instead tints the result 60% toward `night-navy`, thresholding the PCF result into a hard edge. Shadows are never pure black.
- Warm light only from lanterns and candles, in `candle` or `pumpkin`, so light pools contrast with the cool night. Point lights only for the 3 or 4 nearest lanterns (rest use emissive + bloom) to save performance.
- Hemisphere light: dusk-teal sky, stone-blue ground at night.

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
