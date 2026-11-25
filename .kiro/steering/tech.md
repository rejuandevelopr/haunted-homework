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
/apps/hollowmere      3D FPS (Three.js + Vite), and the Lesson Studio page at /studio/ (no Three.js in it)
/apps/seance          2D spirit board tutor (Vite + Canvas or SVG), not built yet
/api                  serverless functions: generate pack, save pack, load pack (see api/README.md)
  /_routes            route sources (folders that start with _ are not routes)
  /generate.js, /pack/index.js, /pack/[id].js   GENERATED bundles that Vercel runs. Do not edit.
/assets               shared models, textures, audio, fonts (see ASSETS.md)
```
Root `package.json` declares workspaces: `kit`, `apps/*`, `api`.

The Lesson Studio is not a separate app: it is the second page (`/studio/`) of `apps/hollowmere`.

## Stack
- TypeScript strict everywhere. Vite for both apps.
- Hollowmere: Three.js, pmndrs `postprocessing`, three-mesh-bvh, Howler.js.
- Séance: plain TypeScript with Canvas or SVG, GSAP for planchette motion.
- Schema and validation: zod.
- Tests: Vitest + fast-check (property based tests).
- AI: server side only, Claude API from `/api` (`@anthropic-ai/sdk`, model from `ANTHROPIC_MODEL`, default `claude-haiku-5-5`). API keys never ship to the browser.
- Storage for shared packs: Neon Postgres (`@neondatabase/serverless`, table `packs` with the pack as `jsonb`, table `rate_limits`). Migrations are SQL files in `api/_db`, run with `npm run db:migrate --workspace @hlk/api`. Develop on the Neon `dev` branch, production data is on `production`.
- QR codes: `qrcode-generator`, drawn in the browser.
- API build: Vercel runs each file in `api/` with Node's own ES module loader, which needs a file extension on every relative import. So esbuild (dev dependency) bundles each route into one JavaScript file: `npm run build --workspace @hlk/api`. The generated files are committed, and `api/_lib/bundle.test.ts` fails when they are out of date. Run the build after changing anything in `api/_lib`, `api/_routes` or `kit/src`.
- Deploy: Vercel from the repo root (Other framework, build command `npm run build --workspace apps/hollowmere`, output `apps/hollowmere/dist`, see `vercel.json`).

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
