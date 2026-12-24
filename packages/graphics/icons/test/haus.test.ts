/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { compositeSemanticPresentation, renderAllBaseLayers } from '../src/index.js';
import { findIconWorkerBinary, NativeIconWorkerPool } from '../src/node/index.js';
import { draw, hash, TILE } from './fixtures/draw.ts';
import { SOURCES } from './fixtures/sources.ts';

interface Taken {
  readonly facts: string;
  readonly planes: Readonly<Record<string, string>>;
}
const fixture = (name: string) => new URL(`fixtures/${name}`, import.meta.url);
const haus: Readonly<Record<string, { readonly ts: Taken; readonly cpp: Taken }>> = JSON.parse(
  readFileSync(fixture('haus.json'), 'utf8'),
);

describe('the TypeScript engine', () => {
  it.each(SOURCES)('draws $name byte for byte as Haus does', async (source) => {
    const [facts, planes] = await draw(
      {
        base: ({ width, height }, pixels) =>
          renderAllBaseLayers(pixels, width, height, { targetSize: TILE }),
        composite: (semantic, options) =>
          compositeSemanticPresentation(semantic, TILE, TILE, options),
      },
      source,
    );
    const hashes = Object.fromEntries(
      Object.entries(planes).map(([key, bytes]) => [key, hash(bytes)]),
    );
    expect({ facts, planes: hashes }).toEqual(haus[source.name]?.ts);
  });
});

// `pnpm --filter @kgx/icons build:worker` makes it; a machine without a compiler has none.
const binary = findIconWorkerBinary();
describe.skipIf(!binary)('the C++ worker', () => {
  const pool = new NativeIconWorkerPool({ binaryPath: binary ?? undefined, threads: 2 });
  afterAll(() => pool.dispose());
  const pixels = gunzipSync(readFileSync(fixture('worker.bin.gz')));
  const plane = TILE * TILE * 4;

  it.each(SOURCES.map((source, index) => ({ source, index, name: source.name })))(
    'draws $name as the worker of Haus does',
    async ({ source, index, name }) => {
      const [facts, planes] = await draw(
        {
          base: async ({ width, height }, rgba) => {
            const layers = await pool.renderAllBase(rgba, width, height, TILE);
            expect(layers.engine).toBe('cpp');
            return layers;
          },
          composite: (semantic, options) => pool.compositeSemantic(semantic, TILE, TILE, options),
        },
        source,
      );
      expect(facts).toBe(haus[name]?.cpp.facts);
      // The fixtures come from arm64; another processor may round a channel the other way.
      const allowed = process.platform === 'darwin' && process.arch === 'arm64' ? 0 : 2;
      Object.entries(planes).forEach(([key, bytes], at) => {
        const start = (index * 8 + at) * plane;
        let worst = 0;
        for (let i = 0; i < plane; i += 1) {
          worst = Math.max(worst, Math.abs((bytes[i] ?? 0) - (pixels[start + i] ?? 0)));
        }
        expect(worst, `${name} ${key}`).toBeLessThanOrEqual(allowed);
      });
    },
  );
});
