/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

// Preserve the upstream JS and WASM bytes in both dev and production. No CDN dependency.
const expected: Record<string, string> = {
  'ort-wasm-simd-threaded.mjs': '30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8',
  'ort-wasm-simd-threaded.wasm': '71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4',
  'ort.wasm.bundle.min.mjs': 'e53392ea5f0e654acf1866c16564b340661ed5d238f692c3c2bd40b940f924a2',
};
export function runtimeFile(name: string) {
  if (!Object.hasOwn(expected, name)) throw new Error('Unknown runtime asset');
  const data = gunzipSync(readFileSync(new URL('../vendor/ort/' + name + '.gz', import.meta.url)));
  if (createHash('sha256').update(data).digest('hex') !== expected[name])
    throw new Error('Invalid ONNX Runtime asset');
  return data;
}

export function localOrt(): Plugin {
  return {
    name: 'studio-local-ort',
    configureServer(server) {
      const cache = new Map<string, Buffer>();
      server.middlewares.use('/face', (req, res, next) => {
        const name = req.url?.split('?')[0].slice(1) ?? '';
        if (!Object.hasOwn(expected, name)) return next();
        const data = cache.get(name) ?? runtimeFile(name);
        cache.set(name, data);
        res.setHeader(
          'Content-Type',
          name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        );
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
        res.end(data);
      });
    },
    generateBundle() {
      for (const name of Object.keys(expected))
        this.emitFile({ type: 'asset', fileName: 'face/' + name, source: runtimeFile(name) });
    },
  };
}
