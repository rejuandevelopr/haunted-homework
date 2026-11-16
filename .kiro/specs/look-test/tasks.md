# Tasks: Look Test

- [x] 1. Project setup
  - Create `/apps/hollowmere` with Vite + TypeScript (strict), install three, postprocessing, three-mesh-bvh, vitest, fast-check.
  - Add `npm run dev`, `npm run build`, `npm test`.
  - _Requirements: 7_

- [x] 2. Asset pipeline
  - Script `scripts/optimize-assets.mjs` using gltf-transform to convert pack GLTFs into compressed `.glb` under `/assets/models`.
  - `kitRegistry.ts` mapping kit keys to model paths.
  - `AssetLoader` with caching.
  - _Requirements: 4_

- [x] 3. Toon materials and palette
  - `palette.ts` with tokens from art-style.md.
  - Shared 3 step ramp texture.
  - `toonify(object)` that replaces all materials.
  - Unit tests for palette and ramp.
  - _Requirements: 2_

- [x] 4. Renderer and postprocessing stack
  - EffectComposer with edge outline, bloom, color grade, vignette.
  - _Requirements: 2, 3_

- [x] 5. Sky dome shader
  - Posterized fbm clouds, moon, drift.
  - _Requirements: 3_

- [x] 6. Street layout and scene builder
  - `street.layout.ts` with buildings, props and lanterns.
  - Layout parser plus property based tests (bounds, unknown kits rejected).
  - Instancing for repeated props.
  - _Requirements: 4_

- [x] 7. Lighting, fog and particles
  - Moon light with shadows, nearest lantern point lights, emissive lanterns, fog, ember particles.
  - _Requirements: 3_

- [x] 8. Player controller
  - Pointer lock, WASD, capsule collision with BVH, street bounds.
  - _Requirements: 1_

- [x] 9. Skeleton preview
  - Load KayKit skeleton, toonify, play idle animation.
  - _Requirements: 5_

- [x] 10. HUD mockup
  - Orders box, health badge and bar with funny label, abilities, ammo.
  - _Requirements: 6_

- [x] 11. Debug overlay and screenshot mode
  - F3 fps and draw calls, P hides HUD and downloads PNG.
  - _Requirements: 7, 8_

- [x] 12. Performance and look review
  - Check 60 fps and draw calls under 300.
  - Take 3 screenshots and review against art-style.md.
  - Take every screenshot at a 1920x1080 viewport so it can be compared with `docs/concept/street.jpg`. A default Playwright MCP window is smaller and portrait (the first review used 677x861), which changes the framing and the sky coverage. In Playwright MCP, call `browser_resize` with 1920x1080 before `browser_take_screenshot`.
  - _Requirements: 2, 3, 4, 7_

  Fixes from the first Playwright MCP review against `docs/concept/street.jpg` (Nov 15), ordered by impact. Each fix is done when a 1920x1080 screenshot shows it:

  - [x] 12.1 Houses: crooked half-timbered look
    - Houses lean and overhang so the upper floors close in over the street, as in `street.jpg`. Currently they are tall, flat, upright facades.
    - Dark `night-navy` timber beams, shutters, small paned windows, stone patches and doorsteps. Currently the walls are smooth plaster with plain windows and arched doors.
    - Remove the warm tan wash on the left walls. Walls stay cool blue (`stone-blue`, `night-navy`); warm light comes only from lanterns and candles.
    - _Requirements: 2, 4_

  - [x] 12.2 Cobblestones: chunky stones with curbs
    - Large, chunky stones, each with its own ink outline, in `stone-blue` with `mist` highlights. Currently the foreground reads as flat paving slabs.
    - Fix the thin, noisy outline scribbles on the far cobbles.
    - Add a raised curb along each side of the street.
    - Warm light pools on the stones under each lantern (a light pool every 8 to 12 m).
    - _Requirements: 2, 3, 4_

  - [x] 12.3 Sky, moon and fog: depth at the street end
    - Moon with crater detail and a soft `mist` halo, centered in the rooftop gap at the street end. Currently it is a flat, hard-edged disc off to the upper right.
    - Soft teal mist clouds instead of hard-edged bands.
    - Thicker `dusk-teal` distance fog, so the far houses fade into flat silhouettes.
    - _Requirements: 3_

  - [x] 12.4 Doorstep jack o' lanterns
    - Glowing carved jack o' lanterns on the doorsteps, with light pooling on the steps and stones. Currently the pumpkins are small, scattered and unlit.
    - _Requirements: 3, 4_

  - [x] 12.5 Window candles
    - Candles on the window sills, with a warm glow in the panes. They are missing in the screenshot.
    - _Requirements: 3, 4_

  - [x] 12.6 Wall-bracket lanterns
    - Iron bracket lanterns fixed to the house walls, throwing warm pools onto the walls and stones. Currently the lanterns hang from free-standing gallows posts in the street.
    - Keep the light spacing rule from `art-style.md` (a light pool every 8 to 12 m).
    - _Requirements: 3, 4_

  - [x] 12.7 Remove the stone cross in the foreground
    - The stone cross at the right foreground is not in `street.jpg`. Remove it from the street layout, or move it out of the first-person view.
    - _Requirements: 4_

  - [x] 12.8 Skeleton stays bone colored under lantern light
    - The skeleton's bones keep the `bone` color when it stands in a lantern pool. Currently the lantern light tints them orange.
    - Warm `candle` and `pumpkin` light shows only as a thin rim on the edges facing the lantern.
    - _Requirements: 2, 5_

  - [x] 12.9 Lantern flames inside the glass
    - Each lantern's flame sprite sits inside the lantern glass. Currently the flames float above the lantern roof.
    - _Requirements: 3_

  - [x] 12.10 Less orange wash on the left walls
    - Reduce the flat orange wash on the left building walls, so the walls stay cool blue (`stone-blue`, `night-navy`) and the warm light reads as distinct pools around each lantern.
    - Check together with 12.1 (tan wash on the left walls) and 12.6 (wall-bracket lanterns).
    - _Requirements: 2, 3_
