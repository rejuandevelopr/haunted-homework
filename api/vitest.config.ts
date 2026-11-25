import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Tests live in _lib (Vercel does not route folders that start with an underscore).
    include: ['_lib/**/*.test.ts'],
    passWithNoTests: true,
  },
});
