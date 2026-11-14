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

- [ ] 8. Player controller
  - Pointer lock, WASD, capsule collision with BVH, street bounds.
  - _Requirements: 1_

- [ ] 9. Skeleton preview
  - Load KayKit skeleton, toonify, play idle animation.
  - _Requirements: 5_

- [ ] 10. HUD mockup
  - Orders box, health badge and bar with funny label, abilities, ammo.
  - _Requirements: 6_

- [ ] 11. Debug overlay and screenshot mode
  - F3 fps and draw calls, P hides HUD and downloads PNG.
  - _Requirements: 7, 8_

- [ ] 12. Performance and look review
  - Check 60 fps and draw calls under 300.
  - Take 3 screenshots and review against art-style.md.
  - _Requirements: 2, 3, 4, 7_
