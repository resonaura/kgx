/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Node-only Skia binding; the engine renderer imports it lazily and copes without it. */
const SKIA = /^@napi-rs\/canvas/;

export default defineConfig({
  root: file('.'),
  resolve: {
    conditions: ['development', 'browser', 'module'],
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: /^react-native$/, replacement: file('./src/views.tsx') },
      { find: /^react-native-svg$/, replacement: file('./src/svg.tsx') },
      { find: /^expo-gl$/, replacement: file('./src/gl.tsx') },
    ],
  },
  define: { __DEV__: 'false' },
  optimizeDeps: { exclude: ['@napi-rs/canvas'] },
  build: { outDir: file('../../.cache/parity/site'), rollupOptions: { external: SKIA } },
});
