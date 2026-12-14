/* SPDX-License-Identifier: Apache-2.0. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadRuntimeBundle } from '@kgx/runtime/node';
import { FrameDecoder, encodeFrame } from '@kgx/runtime';
import { createNativeAppHost } from '@kgx/app/native';
import { operatingSystemOf } from '@kgx/app';
import { NODE_CANVAS_BACKEND } from '@kgx/renderer-canvas/node';
import { NODE_IMAGE_SAMPLER } from '@kgx/renderer-native/node';
import type { RuntimeMessage, Props } from '../src/protocol.js';
import type { TestRenderer } from '@kgx/react/testing';

const os = operatingSystemOf(process.platform);
if (!os) throw new Error(`Unsupported probe host: ${process.platform}`);
const host = createNativeAppHost({
  renderer: {},
  appId: 'org.kgx.runtime.probe',
  platform: { os, engine: 'native' },
});
const messages: RuntimeMessage[] = [];
const bundle = loadRuntimeBundle(
  fileURLToPath(new URL('../dist/runtime.bundle.js', import.meta.url)),
);
const catalogue: unknown = JSON.parse(
  readFileSync(new URL('../../../../bindings/catalogue.json', import.meta.url), 'utf8'),
);
const expected = createHash('sha256')
  .update(readFileSync(new URL('../../../../bindings/catalogue.json', import.meta.url)))
  .digest('hex');
assert.equal(bundle.metadata.catalogue, expected);
assert.deepEqual(
  JSON.parse(JSON.stringify(bundle.metadata)),
  JSON.parse(readFileSync(new URL('../dist/runtime.bundle.json', import.meta.url), 'utf8')),
);
assert.equal(typeof catalogue, 'object');
assert.ok(catalogue !== null && typeof catalogue === 'object');
const entries: unknown = Reflect.get(catalogue, 'components');
assert.ok(Array.isArray(entries));
const names = entries.map((entry: unknown) => {
  assert.ok(entry !== null && typeof entry === 'object');
  const name: unknown = Reflect.get(entry, 'name');
  assert.equal(typeof name, 'string');
  return String(name);
});
assert.ok(names.length >= 142, 'The original catalogue component set was reduced');
assert.deepEqual([...bundle.metadata.components].sort(), names.sort());
assert.equal(new Set(bundle.metadata.components).size, names.length);
assert.equal(bundle.metadata.services.length, 14);
const native = process.argv.includes('--native');
const Native = native ? await import('@kgx/react/testing') : undefined;
if (native && !Native?.hasNativeTestRenderer)
  throw new Error('Real native test renderer is required; this probe is not verified');
let renderer: TestRenderer | undefined;
let disposed = 0;
const updates: Props[] = [];
const responses = new FrameDecoder((message) => messages.push(JSON.parse(JSON.stringify(message))));
const runtime = bundle.createSession({
  appHost: host,
  canvas: NODE_CANVAS_BACKEND,
  imageSampler: NODE_IMAGE_SAMPLER,
  send: (frame) => responses.push(frame),
  provider: { mode: 'dark', viewport: { width: 320, height: 180, dpr: 1 } },
  surfaces: (_root, _options, dispatch) => {
    if (!Native) throw new Error('Use --native to mount GPU surfaces');
    renderer = new Native.TestRenderer({ width: 320, height: 180, dispatchEvent: dispatch });
    const owned = renderer;
    return {
      renderer,
      update: (options) => updates.push(options),
      dispose: () => {
        owned.dispose();
        disposed++;
      },
    };
  },
});
function send(message: Record<string, unknown>) {
  const frame = encodeFrame({ v: 1, ...message });
  // Cross-realm byte input is decoded in the VM; there is no decoded-object shortcut.
  for (const byte of frame) runtime.push(Uint8Array.of(byte));
}
try {
  send({ type: 'hello', catalogue: expected });
  assert.equal(messages.at(-1)?.type, 'hello');
  send({ type: 'service', id: 1, service: 'platform', member: 'os' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(messages.at(-1), { v: 1, type: 'result', id: 1, value: os });
  send({ type: 'service', id: 2, service: 'platform', member: 'constructor' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(messages.at(-1)?.type, 'error');
  assert.equal(Reflect.get(messages.at(-1) ?? {}, 'code'), 'denied');
  if (native) {
    send({
      type: 'mount',
      root: 'r',
      tree: {
        id: 'save',
        type: 'KgxButton',
        props: { id: 'save', label: 'Save' },
        events: ['onPress'],
      },
    });
    if (!renderer) throw new Error('No native renderer was created');
    renderer.flush();
    assert.ok(
      renderer.getAllText().join(' ').includes('Save'),
      'Real native tree did not render Save',
    );
    send({
      type: 'patch',
      root: 'r',
      seq: 1,
      ops: [{ op: 'set', node: 'save', props: { label: 'Saved' } }],
    });
    renderer.flush();
    assert.ok(renderer.getAllText().join(' ').includes('Saved'), 'Native patch did not render');
    const button = renderer.findByTestId('save');
    assert.ok(button);
    const bounds = renderer.getElementBounds(button.id);
    assert.ok(bounds);
    renderer.nativeSimulateClick(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    assert.ok(
      messages.some(
        (message) =>
          message.type === 'event' &&
          message.node === 'save' &&
          message.name === 'onPress' &&
          message.seq === 1,
      ),
      'Native hit test did not reach VM component event',
    );
    send({ type: 'window', root: 'r', options: { title: 'Updated' } });
    assert.equal(updates.length, 1);
    send({ type: 'unmount', root: 'r' });
    assert.equal(disposed, 1);
    assert.deepEqual(renderer.getAllText(), []);
    assert.equal(
      messages.filter(
        (message) => message.type === 'error' && Reflect.get(message, 'code') === 'render',
      ).length,
      0,
    );
  }
  await runtime.end();
  responses.end();
  console.log(
    `PASS framed one-script bundle: ${bundle.metadata.components.length} catalogue components, digest, AppHost read/denial${native ? ', real native render/patch/click/unmount' : ''}`,
  );
} finally {
  runtime.dispose();
  await host.dispose();
}
