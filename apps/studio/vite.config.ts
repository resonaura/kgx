import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { conditions: ['development', 'browser', 'module'] },
  // Node-only Skia binding; the engine renderer imports it lazily and copes without it.
  optimizeDeps: { exclude: ['@napi-rs/canvas'] },
});
