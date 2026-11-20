---
inclusion: always
---

# Tech Stack and Code Rules: Haunted Homework

The product is called Haunted Homework. Folders, package names (`@hlk/kit`, `hollowmere-game`) and file paths keep their original names.

## Monorepo (npm workspaces)
```
/kit                  @hlk/kit — shared skeleton (TypeScript library)
  /src/schema         question pack schema (zod) — single source of truth
  /src/engine         answer checking, scoring, adaptive difficulty
  /src/builder        AI lesson builder (prompt -> question pack)
  /src/validate       validator used on every pack before play
  /src/report         learning report
  /src/ui             palette tokens, fonts, narrator lines (framework free)
  /test               unit + property based tests
/apps/hollowmere      3D FPS (Three.js + Vite)
/apps/seance          2D spirit board tutor (Vite + Canvas or SVG)
/apps/studio          Lesson Studio: landing, create, review, share, report (Vite + TypeScript)
/api                  serverless functions: generate pack, save pack, load pack
/assets               shared models, textures, audio, fonts (see ASSETS.md)
```
Root `package.json` declares workspaces: `kit`, `apps/*`, `api`.

## Stack
- TypeScript strict everywhere. Vite for both apps.
- Hollowmere: Three.js, pmndrs `postprocessing`, three-mesh-bvh, Howler.js.
- Séance: plain TypeScript with Canvas or SVG, GSAP for planchette motion.
- Schema and validation: zod.
- Tests: Vitest + fast-check (property based tests).
- AI: server side only, Claude API from `/api`. API keys never ship to the browser.
- Storage for shared packs: a simple key value store (Vercel KV or similar). Packs are JSON.
- Deploy: Vercel (both apps + api).

## Code rules
- Apps import game logic ONLY from `@hlk/kit`. Never copy kit code into an app.
- The kit has no Three.js or DOM dependencies (except `/src/ui` tokens as plain data).
- Every pack, whether hand written or AI generated, passes `validatePack()` before an app can load it. Never load raw AI output.
- Render loop must be allocation free in Hollowmere.
- Instancing for repeated props.

## Performance budget (Hollowmere)
- 60 fps on a mid range laptop at 1080p, under 300 draw calls, first load under 15 MB.

## Definition of done for any task
- Types pass, tests pass, no console errors.
- Runs in Chrome and Firefox.
- New assets listed in ASSETS.md.
- Commit after every task.
