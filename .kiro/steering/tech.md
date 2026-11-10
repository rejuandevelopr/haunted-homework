---
inclusion: always
---

# Tech Stack and Code Rules

## Stack
- Game: Three.js (latest stable), TypeScript, Vite.
- Postprocessing: pmndrs `postprocessing` library (edge outline, bloom, vignette, color grading).
- Physics and collision: simple capsule versus static colliders (three-mesh-bvh). No heavy physics engine.
- Audio: Howler.js.
- Portal and level API: Next.js app (separate folder `/portal`), serverless routes for saving and loading levels.
- AI level builder: LLM call on the server only, returns JSON that must pass the level schema validator.
- Tests: Vitest for unit tests, fast-check for property based tests.

## Folder layout
```
/game        Three.js game (Vite)
  /src/core      loop, input, camera, player controller
  /src/render    toon material, outline, sky, fog, postprocessing
  /src/entities  enemies, pickups, projectiles
  /src/level     level loader, kit registry, schema, validator
  /src/ui        HUD, menus, narrator subtitles
/portal      Next.js portal, gallery, share pages, level API
/shared      level schema and validator shared by game and portal
/assets      models, textures, audio, fonts (see ASSETS.md)
```

## Code rules
- TypeScript strict mode. No `any` without a comment explaining why.
- The level schema lives ONLY in `/shared` and is the single source of truth.
- Every generated or user level goes through `validateLevel()` before it is loaded. Never load raw AI output.
- Keep the render loop allocation free (reuse vectors, no `new` in `update()`).
- Use instancing for repeated props (graves, fences, pumpkins).
- Every asset loads as compressed `.glb` from `/assets`.

## Performance budget
- 60 fps on a mid range laptop (integrated GPU) at 1080p.
- Under 300 draw calls per frame.
- Total first load under 15 MB.

## Definition of done for any task
- Types pass, tests pass, no console errors.
- Runs in Chrome and Firefox.
- No new asset added without an entry in ASSETS.md.
