/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { defineConfig } from 'vite';
import { localOrt } from './server/ort.js';
import { kgxSyncProxyPlugin } from './server/sync-proxy.js';

/** Node-only Skia binding; the engine renderer imports it lazily and copes without it. */
const SKIA = /^@napi-rs\/canvas/;

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Resource-Policy': 'same-origin',
} as const;

/**
 * The monitor of the desktop tells how long each program takes to draw itself. React measures that
 * only in the builds that are made for it.
 */
const PROFILING = [
  { find: /^react-dom\/client$/, replacement: 'react-dom/profiling' },
  {
    find: /^react-reconciler$/,
    replacement: 'react-reconciler/cjs/react-reconciler.profiling.js',
  },
];

export default defineConfig(({ command }) => ({
  plugins: [kgxSyncProxyPlugin(), localOrt()],
  server: { headers: ISOLATION_HEADERS },
  preview: { headers: ISOLATION_HEADERS },
  resolve: {
    conditions: ['development', 'browser', 'module'],
    alias: command === 'build' ? PROFILING : [],
  },
  optimizeDeps: { exclude: ['@napi-rs/canvas'] },
  build: { rollupOptions: { external: SKIA, input: ['index.html', 'desktop.html'] } },
}));
