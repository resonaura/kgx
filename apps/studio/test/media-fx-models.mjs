/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runtimeFile } from '../server/ort.ts';

const EXPECTED_SHA256 = {
  'selfie-segmentation.onnx': '3241ac4ad8aa35bdaf33946776db29f7c283a413aa0b0dacb9483594b4531aad',
  'palm-detection.onnx': '78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c',
  'hand-pose.onnx': 'db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c',
  'deepfilter.onnx': 'e1157049059434ae0d5857e32c812abea227b975e946b2eb64d001abbce156d3',
};

const folder = await mkdtemp(join(tmpdir(), 'kgx-mediafx-ort-'));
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
ort.env.wasm.wasmPaths = root;
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmBinary = await readFile(new URL('ort-wasm-simd-threaded.wasm', root));

test('bundled Hugging Face MediaFX ONNX weights match SHA-256 and execute offline on vendored ORT', async () => {
  for (const [file, expectedSha] of Object.entries(EXPECTED_SHA256)) {
    const bytes = new Uint8Array(
      await readFile(new URL('../public/media-fx/' + file, import.meta.url)),
    );
    const actualSha = createHash('sha256').update(bytes).digest('hex');
    assert.equal(actualSha, expectedSha, `SHA-256 mismatch for ${file}`);
  }

  // Execute Selfie Segmentation end-to-end
  const segBytes = new Uint8Array(
    await readFile(new URL('../public/media-fx/selfie-segmentation.onnx', import.meta.url)),
  );
  const seg = await ort.InferenceSession.create(segBytes, { executionProviders: ['wasm'] });
  try {
    const out = await seg.run({
      pixel_values: new ort.Tensor('float32', new Float32Array(3 * 256 * 256), [1, 3, 256, 256]),
    });
    assert.equal(out.alphas.data.length, 256 * 256);
    assert.ok(out.alphas.data.every(Number.isFinite));
  } finally {
    await seg.release();
  }

  // Execute Hand Pose 21-keypoint estimator end-to-end
  const handBytes = new Uint8Array(
    await readFile(new URL('../public/media-fx/hand-pose.onnx', import.meta.url)),
  );
  const hand = await ort.InferenceSession.create(handBytes, { executionProviders: ['wasm'] });
  try {
    const out = await hand.run({
      input_1: new ort.Tensor('float32', new Float32Array(224 * 224 * 3), [1, 224, 224, 3]),
    });
    assert.equal(out.Identity.data.length, 63);
    assert.ok(out.Identity.data.every(Number.isFinite));
  } finally {
    await hand.release();
  }

  // Execute DeepFilterNet3 ONNX voice isolation end-to-end
  const dfBytes = new Uint8Array(
    await readFile(new URL('../public/media-fx/deepfilter.onnx', import.meta.url)),
  );
  const df = await ort.InferenceSession.create(dfBytes, { executionProviders: ['wasm'] });
  try {
    const out = await df.run({
      feat_erb: new ort.Tensor('float32', new Float32Array(1 * 1 * 4 * 32), [1, 1, 4, 32]),
      feat_spec: new ort.Tensor('float32', new Float32Array(1 * 2 * 4 * 96), [1, 2, 4, 96]),
    });
    assert.equal(out.erb_mask.data.length, 4 * 32);
    assert.ok(out.erb_mask.data.every(Number.isFinite));
  } finally {
    await df.release();
  }
});
