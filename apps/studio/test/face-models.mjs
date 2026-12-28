/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runtimeFile } from '../server/ort.ts';
import { openModels } from '../src/face/models.ts';

const folder = await mkdtemp(join(tmpdir(), 'kgx-ort-'));
after(() => rm(folder, { recursive: true, force: true }));
const root = pathToFileURL(folder + '/').href;
for (const file of [
  'ort.wasm.bundle.min.mjs',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
]) {
  await writeFile(join(folder, file), runtimeFile(file));
}
const ort = await import(root + 'ort.wasm.bundle.min.mjs');
ort.env.wasm.wasmBinary = await readFile(new URL('ort-wasm-simd-threaded.wasm', root));
test('rejects damaged model before creating a session', async () => {
  await assert.rejects(
    openModels(root, async () => new Response('bad download')),
    /Invalid model/,
  );
});
test('bundled ONNX Runtime executes the exact pinned models offline', async () => {
  const models = await openModels(
    root,
    async (url) =>
      new Response(
        await readFile(new URL('../public/face/' + url.slice(root.length), import.meta.url)),
      ),
  );
  const shapes = {
    yunet: [[1, 3, 640, 640], { cls_8: 6400, obj_16: 1600, bbox_32: 1600, kps_8: 64000 }],
    mesh: [[1, 256, 256, 3], { Identity: 1434, Identity_1: 1 }],
    pad: [[1, 3, 80, 80], { output: 3 }],
    sface: [[1, 3, 112, 112], { fc1: 128 }],
  };
  for (const [name, [shape, outputs]] of Object.entries(shapes)) {
    const session = models[name];
    try {
      const out = await models.run(session, new Float32Array(shape.reduce((a, b) => a * b)), shape);
      for (const [key, n] of Object.entries(outputs)) {
        assert.equal(out[key].data.length, n, name + ' ' + key);
        assert.ok(out[key].data.every(Number.isFinite));
      }
      if (name === 'mesh') assert.ok(out.Identity_1.data[0] < 2);
      if (name === 'yunet')
        for (const stride of [8, 16, 32]) {
          const confidence = out['obj_' + stride].data;
          assert.ok(out['cls_' + stride].data.every((v, i) => v * confidence[i] < 0.8 ** 2));
        }
    } finally {
      await session.release();
    }
  }
});
