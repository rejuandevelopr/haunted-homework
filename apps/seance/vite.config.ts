import { defineConfig } from 'vitest/config';

// The Séance Tutor is served at /seance/ on the same site as Hollowmere. Its build is written into the
// Hollowmere output folder, so the root build must build Hollowmere first (it empties its own dist).
export default defineConfig({
  base: '/seance/',
  publicDir: false,
  build: {
    target: 'es2022',
    outDir: '../hollowmere/dist/seance',
    emptyOutDir: true,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
