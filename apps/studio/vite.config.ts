/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { defineConfig } from 'vite';
import { kgxSyncProxyPlugin } from './server/sync-proxy.js';

/** Node-only Skia binding; the engine renderer imports it lazily and copes without it. */
const SKIA = /^@napi-rs\/canvas/;

export default defineConfig({
  plugins: [kgxSyncProxyPlugin()],
  resolve: { conditions: ['development', 'browser', 'module'] },
  optimizeDeps: { exclude: ['@napi-rs/canvas'] },
  build: { rollupOptions: { external: SKIA, input: ['index.html', 'desktop.html'] } },
});
