import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Serve the shared /assets folder at the site root: /models/... -> assets/models/...
  publicDir: '../../assets',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1000,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
