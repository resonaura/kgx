import { defineConfig } from 'vite';

/** Node-only Skia binding; the engine renderer imports it lazily and copes without it. */
const SKIA = /^@napi-rs\/canvas/;

export default defineConfig({
  resolve: { conditions: ['development', 'browser', 'module'] },
  optimizeDeps: { exclude: ['@napi-rs/canvas'] },
  build: { rollupOptions: { external: SKIA, input: ['index.html', 'desktop.html'] } },
});
