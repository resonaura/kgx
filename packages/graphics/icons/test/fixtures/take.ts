/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// Takes the fixtures from a built Haus: node take.ts <haus>/packages/icons/dist
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { draw, hash, TILE, type Engine } from './draw.ts';
import { SOURCES } from './sources.ts';

const dist = resolve(process.argv[2] ?? '');
const engine = await import(`${dist}/index.js`);
const node = await import(`${dist}/node/index.js`);
const pool = new node.NativeIconWorkerPool({ threads: 2, binaryPath: `${dist}/haus-icon-worker` });

const engines: Record<string, Engine> = {
  ts: {
    base: (source, pixels) =>
      engine.renderAllBaseLayers(pixels, source.width, source.height, { targetSize: TILE }),
    composite: (semantic, options) =>
      engine.compositeSemanticPresentation(semantic, TILE, TILE, options),
  },
  cpp: {
    base: (source, pixels) => pool.renderAllBase(pixels, source.width, source.height, TILE),
    composite: (semantic, options) => pool.compositeSemantic(semantic, TILE, TILE, options),
  },
};

const hashes: Record<string, unknown> = {};
const pixels: Uint8Array[] = [];
for (const [name, source] of SOURCES.map((item) => [item.name, item] as const)) {
  const entry: Record<string, unknown> = {};
  for (const [kind, tool] of Object.entries(engines)) {
    const [facts, planes] = await draw(tool, source);
    entry[kind] = {
      facts,
      planes: Object.fromEntries(Object.entries(planes).map(([key, bytes]) => [key, hash(bytes)])),
    };
    if (kind === 'cpp') pixels.push(...Object.values(planes).map((bytes) => new Uint8Array(bytes)));
  }
  hashes[name] = entry;
}
pool.dispose();
writeFileSync(new URL('haus.json', import.meta.url), `${JSON.stringify(hashes, null, 2)}\n`);
writeFileSync(new URL('worker.bin.gz', import.meta.url), gzipSync(Buffer.concat(pixels), { level: 9 }));
