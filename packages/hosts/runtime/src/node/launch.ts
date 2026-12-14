/* SPDX-License-Identifier: Apache-2.0. */
import { fileURLToPath } from 'node:url';
import { operatingSystemOf, UnsupportedError } from '@kgx/app';
import { createNativeAppHost } from '@kgx/app/native';
import { NODE_CANVAS_BACKEND } from '@kgx/renderer-canvas/node';
import { NODE_IMAGE_SAMPLER } from '@kgx/renderer-native/node';
import { loadRuntimeBundle } from './bundle.js';
import { serveStdio } from './stdio.js';
import type { Props } from '../protocol.js';

function dimension(options: Props | undefined, key: string, fallback: number): number {
  const value = options?.[key] ?? fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 8192)
    throw new Error(`Headless ${key} must be an integer in 1..8192`);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0] !== '--headless')
    throw new Error('Usage: node dist/node/launch.js --headless (live windows remain K9.1b4)');
  const os = operatingSystemOf(process.platform);
  if (!os) throw new Error(`Unsupported native host ${process.platform}`);
  const { TestRenderer, hasNativeTestRenderer } = await import('@kgx/react/testing');
  if (!hasNativeTestRenderer)
    throw new Error(
      'Real native test renderer unavailable; headless surfaces are not verified on this host',
    );
  const bundle = loadRuntimeBundle(fileURLToPath(new URL('../runtime.bundle.js', import.meta.url)));
  const host = createNativeAppHost({
    renderer: {},
    appId: 'org.kgx.runtime.headless',
    platform: { os, engine: 'native' },
  });
  try {
    await serveStdio(process.stdin, process.stdout, (send) =>
      bundle.createSession({
        send,
        appHost: host,
        canvas: NODE_CANVAS_BACKEND,
        imageSampler: NODE_IMAGE_SAMPLER,
        provider: { mode: 'dark' },
        surfaces: (_root, options, dispatch) => {
          const renderer = new TestRenderer({
            width: dimension(options, 'width', 1280),
            height: dimension(options, 'height', 800),
            dispatchEvent: dispatch,
          });
          return {
            renderer,
            update: () => {
              throw new UnsupportedError(
                'window',
                os,
                'native',
                'offscreen test surfaces have no mutable window chrome or size',
              );
            },
            dispose: () => renderer.dispose(),
          };
        },
      }),
    );
  } finally {
    await host.dispose();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
