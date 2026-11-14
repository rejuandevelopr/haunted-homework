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
`postprocessing` edge detection on depth and normals, ink color #141014, 3 px at 1080p. Lines cover silhouettes and inner edges (overlaps and creases). Thickness scales with resolution. Inverted hull reserved for viewmodel and boss later.

### Postprocessing order
RenderPass → Outline (edge) → Bloom (luminance threshold so only lights glow) → Color grade (LUT or simple tint toward palette) → Vignette → Tone mapping.

### Sky
Inverted sphere, custom ShaderMaterial: 2 octave fbm noise clouds stepped into 3 bands (posterized to match the toon look), a moon disc with a soft halo, slow uv drift over time.

### Fog
`THREE.FogExp2` in night-purple, density tuned so the street end is about 70 percent faded.

### Lighting
- Key light: directional moon light in `moonlight` (#DCD4F2, pale lavender-white), one shadow map 2048, tight frustum around the street.
- Warm light only from lanterns and candles, in `candle` or `pumpkin`, so light pools contrast with the cool night. Point lights only for the 3 or 4 nearest lanterns (rest use emissive + bloom) to save performance.
- Hemisphere light: night-purple sky, dusk-plum ground.

### Layout format
`street.layout.ts` exports an array of `{ kit: string, pos: [x,y,z], rotY: number, scale?: number }`. The kit key maps to a model path in `kitRegistry.ts`. This is the same format the AI level builder will use later, so we validate the idea early.

### Collision
Merge static collider meshes into one BVH. Player is a capsule (radius 0.35, height 1.7) with a simple sweep and slide.

### HUD
Plain HTML/CSS layered over the canvas, CSS variables for palette tokens, fonts loaded from Google Fonts.

## Testing
- Unit: palette lookup, ramp texture creation, layout parser.
- Property based (fast-check): for any random valid layout entry, the parser returns a placed object inside street bounds, and unknown kit keys are rejected.
- Manual: screenshot review against the art style checklist.
