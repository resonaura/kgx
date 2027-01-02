/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, createReadStream } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { yuzuHardenedProxyPlugin } from './server/proxy.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const STUDIO_PUBLIC = resolve(HERE, '../studio/public');
const SKIA = /^@napi-rs\/canvas/;

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Resource-Policy': 'same-origin',
} as const;

const MIME: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** Shares bundled Studio font assets under `/fonts/*` without duplicating font binaries. */
function sharedFontsPlugin(): Plugin {
  const serveFont = (
    url: string | undefined,
    res: import('node:http').ServerResponse,
    next: () => void,
  ) => {
    if (!url || !url.startsWith('/fonts/')) {
      next();
      return;
    }
    const rel = decodeURIComponent(url.split('?')[0]!).replace(/^\/+/, '');
    if (rel.includes('..')) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }
    const abs = resolve(STUDIO_PUBLIC, rel);
    if (!abs.startsWith(join(STUDIO_PUBLIC, 'fonts')) || !existsSync(abs)) {
      next();
      return;
    }
    res.setHeader('Content-Type', MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    createReadStream(abs).pipe(res);
  };
  return {
    name: 'yuzu-shared-fonts',
    configureServer(server) {
      server.middlewares.use((req, res, next) => serveFont(req.url, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => serveFont(req.url, res, next));
    },
  };
}

export default defineConfig(() => {
  const port = Number(process.env.YUZU_DEV_WEB_PORT ?? 5174);
  const attachProxy = !process.env.YUZU_DEV_DELEGATED_PROXY;
  return {
    plugins: [sharedFontsPlugin(), ...(attachProxy ? [yuzuHardenedProxyPlugin({ port })] : [])],
    server: { port, headers: ISOLATION_HEADERS },
    preview: { port, headers: ISOLATION_HEADERS },
    resolve: {
      conditions: ['development', 'browser', 'module'],
    },
    optimizeDeps: { exclude: ['@napi-rs/canvas', 'koffi'] },
    build: {
      rollupOptions: {
        external: [SKIA, /^koffi$/],
        input: ['index.html'],
      },
    },
  };
});
