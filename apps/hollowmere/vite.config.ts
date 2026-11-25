import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The Vite dev server does not run the functions in /api. To try the Studio against a deployed preview, start
// the dev server with API_PROXY_TARGET set to its address, for example https://my-preview.vercel.app
const apiProxyTarget = process.env.API_PROXY_TARGET;

export default defineConfig({
  // Serve the shared /assets folder at the site root: /models/... -> assets/models/...
  publicDir: '../../assets',
  server: apiProxyTarget ? { proxy: { '/api': { target: apiProxyTarget, changeOrigin: true } } } : {},
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1000,
    // Two pages: the game (index.html) and the Lesson Studio (studio/index.html, served at /studio/).
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        studio: fileURLToPath(new URL('./studio/index.html', import.meta.url)),
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
