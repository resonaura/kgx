/* SPDX-License-Identifier: Apache-2.0. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { FrameDecoder, encodeFrame, type RuntimeMessage } from '@kgx/runtime';
import { loadRuntimeBundle } from '@kgx/runtime/node';
import { createNativeAppHost } from '@kgx/app/native';
import { operatingSystemOf, type AppHost, type LaunchRequest } from '@kgx/app';
import { NODE_CANVAS_BACKEND } from '@kgx/renderer-canvas/node';
import { NODE_IMAGE_SAMPLER } from '@kgx/renderer-native/node';
import { TestRenderer, hasNativeTestRenderer } from '@kgx/react/testing';

if (!hasNativeTestRenderer)
  throw new Error('Real native surfaces required; conformance not verified');
const os = operatingSystemOf(process.platform);
if (!os) throw new Error(`Unsupported host ${process.platform}`);
const native = createNativeAppHost({
  renderer: {},
  appId: 'org.kgx.conformance',
  platform: { os, engine: 'native' },
});
// Explicit memory ports test VM transport and lifetime, not physical OS service integration.
let clipboard = 'initial';
const launch = new Set<(request: LaunchRequest) => void>();
const quitting = new Set<() => void | Promise<void>>();
const host: AppHost = {
  ...native,
  clipboard: {
    support: { supported: true },
    readText: async () => clipboard,
    writeText: async (value) => {
      clipboard = value;
    },
  },
  launch: {
    support: { supported: true },
    onOpen: (listener) => {
      launch.add(listener);
      return () => {
        launch.delete(listener);
      };
    },
  },
  lifecycle: {
    support: { supported: true },
    quit: async () => {
      await Promise.all([...quitting].map((listener) => listener()));
    },
    onBeforeQuit: (listener) => {
      quitting.add(listener);
      return () => {
        quitting.delete(listener);
      };
    },
  },
};
const bundle = loadRuntimeBundle(
  fileURLToPath(new URL('../dist/runtime.bundle.js', import.meta.url)),
);
const evidence = mkdtempSync(join(tmpdir(), 'kgx-conformance-'));
let passed = false;
const messages: RuntimeMessage[] = [];
const responses = new FrameDecoder((value) => messages.push(JSON.parse(JSON.stringify(value))));
const renderers = new Map<string, TestRenderer>();
const released: string[] = [];
const session = bundle.createSession({
  appHost: host,
  canvas: NODE_CANVAS_BACKEND,
  imageSampler: NODE_IMAGE_SAMPLER,
  send: (bytes) => responses.push(bytes),
  provider: { mode: 'dark', viewport: { width: 400, height: 240, dpr: 1 } },
  surfaces: (id, _options, dispatch) => {
    const renderer = new TestRenderer({ width: 400, height: 240, dispatchEvent: dispatch });
    renderer.clockPause();
    renderers.set(id, renderer);
    return {
      renderer,
      update: () => {
        throw new Error('No live window chrome');
      },
      dispose: () => {
        renderer.dispose();
        released.push(id);
      },
    };
  },
});
/** Decode actual GPU readback PNGs at full resolution; no sampled/downscaled comparison. */
async function pixels(renderer: TestRenderer, path: string): Promise<Uint8Array> {
  renderer.captureScreenshot(path);
  const image = await loadImage(path);
  const { width, height } = renderer.getWindowSize();
  // Window size is logical; GPU readback is physical (2x on the observed Retina host).
  assert.ok(image.width >= width && image.height >= height);
  assert.equal(image.width / width, image.height / height, 'GPU readback changed aspect ratio');
  const context = NODE_CANVAS_BACKEND.createCanvas(image.width, image.height).getContext('2d');
  context.drawImage(image, 0, 0);
  return new Uint8Array(context.getImageData(0, 0, image.width, image.height).data);
}

function send(message: Record<string, unknown>) {
  const frame = encodeFrame({ v: 1, ...message });
  // Vary split positions, including inside MessagePack strings, rather than calling receive.
  for (let offset = 0; offset < frame.length; offset += 7)
    session.push(frame.subarray(offset, offset + 7));
}
function renderer(id: string) {
  const value = renderers.get(id);
  assert.ok(value, `Missing native surface ${id}`);
  return value;
}
function text(id: string) {
  const value = renderer(id);
  value.flush();
  return value.getAllText().join(' ');
}
function button(label: string) {
  return {
    id: 'button',
    type: 'KgxButton',
    ref: true,
    props: { id: 'button', label },
    events: ['onPress'],
  };
}
function tree(label: string) {
  return {
    id: 'stack',
    type: 'Stack',
    children: [
      button(label),
      { id: 'text', type: 'Text', children: [{ id: 'label', text: `${label} details` }] },
    ],
  };
}
function click(id: string) {
  const value = renderer(id);
  value.flush();
  const target = value.findByTestId('button');
  assert.ok(target);
  const bounds = value.getElementBounds(target.id);
  assert.ok(bounds);
  value.nativeSimulateClick(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}
function lastError(code: string) {
  const message = messages.at(-1);
  assert.ok(message?.type === 'error');
  assert.equal(message.code, code);
  return message;
}
async function reply(id: number) {
  // Await the actual response with a bounded deadline; do not assume a fixed microtask count.
  const deadline = performance.now() + 5000;
  for (;;) {
    const message = messages.find(
      (value) =>
        'id' in value && value.id === id && (value.type === 'result' || value.type === 'error'),
    );
    if (message) return message;
    assert.ok(performance.now() < deadline, `No reply for ${id}`);
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}
try {
  send({ type: 'hello', catalogue: 'wrong' });
  lastError('catalogue');
  send({ type: 'hello', catalogue: bundle.metadata.catalogue });
  assert.equal(messages.at(-1)?.type, 'hello');
  send({ type: 'mount', root: 'bad', tree: { id: 'x', type: 'MissingComponent' } });
  lastError('unknown-type');
  assert.equal(renderers.size, 0);
  for (const [root, label] of [
    ['alpha', 'Alpha'],
    ['bravo', 'Bravo'],
  ] as const) {
    send({ type: 'mount', root, tree: tree(label) });
    assert.deepEqual(messages.at(-1), { v: 1, type: 'ack', root, seq: 0 });
  }
  assert.match(text('alpha'), /Alpha/);
  assert.match(text('bravo'), /Bravo/);
  send({ type: 'mount', root: 'alpha', tree: tree('Duplicate') });
  lastError('root-exists');
  const before = await pixels(renderer('alpha'), join(evidence, 'alpha-before.png'));
  const sibling = await pixels(renderer('bravo'), join(evidence, 'bravo-before.png'));
  send({
    type: 'patch',
    root: 'alpha',
    seq: 1,
    ops: [
      { op: 'set', node: 'button', props: { label: 'Must roll back' } },
      { op: 'remove', node: 'missing' },
    ],
  });
  assert.equal(lastError('unknown-node').op, 1);
  assert.match(text('alpha'), /Alpha/);
  assert.doesNotMatch(text('alpha'), /Must roll back/);
  assert.equal(
    Buffer.compare(await pixels(renderer('alpha'), join(evidence, 'alpha-rollback.png')), before),
    0,
    'Rejected patch changed GPU pixels',
  );
  click('alpha');
  assert.deepEqual(messages.at(-1), {
    v: 1,
    type: 'event',
    root: 'alpha',
    node: 'button',
    name: 'onPress',
    args: [],
    seq: 0,
  });

  send({
    type: 'patch',
    root: 'alpha',
    seq: 1,
    ops: [
      { op: 'set', node: 'button', props: { label: 'Updated' } },
      { op: 'text', node: 'label', text: 'updated details' },
      {
        op: 'insert',
        parent: 'stack',
        index: 0,
        node: { id: 'extra', type: 'Text', children: [{ id: 'extra-text', text: 'Inserted' }] },
      },
      { op: 'move', node: 'extra', index: 2 },
    ],
  });
  assert.equal(messages.at(-1)?.type, 'ack');
  assert.match(text('alpha'), /Updated/);
  assert.match(text('alpha'), /updated details/);
  assert.match(text('alpha'), /Inserted/);
  assert.match(text('bravo'), /Bravo/);
  assert.doesNotMatch(text('bravo'), /Updated/);
  assert.notEqual(
    Buffer.compare(await pixels(renderer('alpha'), join(evidence, 'alpha-patched.png')), before),
    0,
    'Accepted patch did not change GPU pixels',
  );
  assert.deepEqual(
    await pixels(renderer('bravo'), join(evidence, 'bravo-after-patch.png')),
    sibling,
  );
  send({ type: 'patch', root: 'alpha', seq: 1, ops: [] });
  lastError('stale-seq');
  send({
    type: 'patch',
    root: 'alpha',
    seq: 2,
    ops: [{ op: 'unlisten', node: 'button', events: ['onPress'] }],
  });
  const count = messages.length;
  click('alpha');
  assert.equal(messages.length, count);
  send({
    type: 'patch',
    root: 'alpha',
    seq: 3,
    ops: [
      { op: 'listen', node: 'button', events: ['onPress'] },
      { op: 'unset', node: 'button', keys: ['label'] },
      { op: 'remove', node: 'extra' },
      {
        op: 'replace',
        node: 'text',
        with: {
          id: 'replacement',
          type: 'Text',
          children: [{ id: 'replacement-text', text: 'Replaced' }],
        },
      },
    ],
  });
  assert.match(text('alpha'), /Replaced/);
  assert.doesNotMatch(text('alpha'), /Inserted|updated details/);
  click('alpha');
  assert.equal(Reflect.get(messages.at(-1) ?? {}, 'seq'), 3);
  for (const [id, method] of [
    [10, 'scrollIntoView'],
    [11, 'constructor'],
    [12, 'missing'],
  ] as const)
    send({ type: 'call', id, root: 'bravo', node: 'button', method, args: [] });
  assert.deepEqual(await reply(10), { v: 1, type: 'result', id: 10, value: null });
  for (const id of [11, 12]) {
    const value = await reply(id);
    assert.ok(value.type === 'error');
    assert.equal(value.code, 'no-handle');
  }
  send({ type: 'service', id: 20, service: 'clipboard', member: 'support' });
  assert.deepEqual(await reply(20), { v: 1, type: 'result', id: 20, value: { supported: true } });
  send({
    type: 'service',
    id: 21,
    service: 'clipboard',
    member: 'writeText',
    args: ['cross-realm'],
  });
  await reply(21);
  send({ type: 'service', id: 22, service: 'clipboard', member: 'readText' });
  assert.deepEqual(await reply(22), { v: 1, type: 'result', id: 22, value: 'cross-realm' });
  send({ type: 'service', id: 23, service: 'clipboard', member: 'constructor' });
  const denied = await reply(23);
  assert.ok(denied.type === 'error');
  assert.equal(denied.code, 'denied');
  send({ type: 'subscribe', id: 30, service: 'launch', member: 'onOpen' });
  await reply(30);
  assert.equal(launch.size, 1);
  const lateLaunch = [...launch][0];
  assert.ok(lateLaunch);
  lateLaunch({ kind: 'file', path: '/memory/例.kgx' });
  assert.deepEqual(messages.at(-1), {
    v: 1,
    type: 'stream',
    id: 30,
    args: [{ kind: 'file', path: '/memory/例.kgx' }],
  });
  send({ type: 'unsubscribe', id: 30 });
  assert.equal(launch.size, 0);
  const unsubscribed = messages.length;
  lateLaunch({ kind: 'url', url: 'kgx://late' });
  assert.equal(messages.length, unsubscribed);
  send({ type: 'subscribe', id: 31, service: 'lifecycle', member: 'onBeforeQuit' });
  await reply(31);
  let done = false;
  const quit = host.lifecycle.quit().then(() => {
    done = true;
  });
  const stream = messages.at(-1);
  assert.ok(stream?.type === 'stream');
  assert.equal(stream.id, 31);
  assert.ok(stream.reply);
  await Promise.resolve();
  assert.equal(done, false);
  send({ type: 'reply', id: stream.reply });
  await quit;
  assert.equal(done, true);
  send({ type: 'unmount', root: 'alpha' });
  assert.deepEqual(released, ['alpha']);
  assert.throws(() => renderer('alpha').flush(), /disposed/i);
  assert.match(text('bravo'), /Bravo/);
  assert.equal(
    Buffer.compare(await pixels(renderer('bravo'), join(evidence, 'bravo-alone.png')), sibling),
    0,
    'Closing alpha changed bravo pixels',
  );
  click('bravo');
  assert.equal(Reflect.get(messages.at(-1) ?? {}, 'root'), 'bravo');
  send({ type: 'mount', root: 'alpha', tree: tree('Reopened') });
  assert.match(text('alpha'), /Reopened/);
  send({ type: 'patch', root: 'missing', seq: 1, ops: [] });
  lastError('unknown-root');
  await session.end();
  responses.end();
  assert.deepEqual(released, ['alpha', 'bravo', 'alpha']);
  assert.equal(quitting.size, 0);
  for (const value of renderers.values()) assert.throws(() => value.flush(), /disposed/i);
  assert.equal(
    messages.filter((value) => value.type === 'error' && value.code === 'render').length,
    0,
  );
  for (const brokenCleanup of [false, true]) {
    const owners: TestRenderer[] = [];
    let closed = 0;
    let delivered = 0;
    const failures: RuntimeMessage[] = [];
    const reader = new FrameDecoder((value) => failures.push(JSON.parse(JSON.stringify(value))));
    const failed = bundle.createSession({
      appHost: host,
      canvas: NODE_CANVAS_BACKEND,
      imageSampler: NODE_IMAGE_SAMPLER,
      send: (bytes) => {
        delivered++;
        reader.push(bytes);
      },
      surfaces: (_id, _options, dispatch) => {
        const owner = new TestRenderer({ width: 240, height: 160, dispatchEvent: dispatch });
        owners.push(owner);
        return {
          renderer: owner,
          update: () => {
            throw new Error('No live chrome');
          },
          dispose: () => {
            owner.dispose();
            closed++;
            if (brokenCleanup && closed === 1) throw new Error('Injected port cleanup failure');
          },
        };
      },
    });
    try {
      failed.push(
        Buffer.concat(
          ['one', 'two'].map((root) =>
            Buffer.from(encodeFrame({ v: 1, type: 'mount', root, tree: button(root) })),
          ),
        ),
      );
      assert.equal(owners.length, 2);
      failed.push(
        encodeFrame({
          v: 1,
          type: 'patch',
          root: 'one',
          seq: 1,
          ops: [{ op: 'set', node: 'button', props: { label: { invalid: true } } }],
        }),
      );
      assert.ok(
        failures.some(
          (message) =>
            message.type === 'error' && message.code === 'render' && message.root === 'one',
        ),
      );
      failed.push(
        encodeFrame({
          v: 1,
          type: 'patch',
          root: 'one',
          seq: 2,
          ops: [{ op: 'set', node: 'button', props: { label: 'Recovered' } }],
        }),
      );
      const recovered = owners[0];
      assert.ok(recovered);
      recovered.flush();
      assert.match(recovered.getAllText().join(' '), /Recovered/);

      failed.push(
        encodeFrame({ v: 1, type: 'subscribe', id: 50, service: 'launch', member: 'onOpen' }),
      );
      const late = [...launch][0];
      assert.ok(late);
      let awaited = false;
      failed.push(
        encodeFrame({
          v: 1,
          type: 'subscribe',
          id: 51,
          service: 'lifecycle',
          member: 'onBeforeQuit',
        }),
      );
      const pending = host.lifecycle.quit().then(() => {
        awaited = true;
      });
      await Promise.resolve();
      assert.equal(awaited, false);
      assert.throws(
        () => failed.push(Uint8Array.of(0, 0, 0, 1, 0xc1)),
        brokenCleanup ? /teardown failed/ : /Invalid MessagePack frame/,
      );
      await pending;
      assert.equal(awaited, true);
      assert.equal(closed, 2, 'Malformed input or one cleanup failure leaked another surface');
      assert.equal(launch.size, 0);
      assert.equal(quitting.size, 0);
      const count = delivered;
      late({ kind: 'url', url: 'kgx://after-failure' });
      assert.equal(delivered, count);
      for (const owner of owners) {
        assert.equal(owner.getRetainedElementCount(), 0);
        assert.throws(() => owner.flush(), /disposed/i);
      }
    } finally {
      failed.dispose();
    }
    assert.equal(closed, 2, 'Repeated disposal released an owner twice');
  }
  passed = true;
  console.log(
    'PASS framed native bundle conformance: simultaneous roots, all patch operations/rollback, native events, ref success/denial, service DTO/calls/subscriptions/reply, exact GPU pixel rollback/sibling isolation, reopen, EOF/malformed-frame cleanup and cleanup failure isolation',
  );
} finally {
  session.dispose();
  await native.dispose();
  if (passed) rmSync(evidence, { recursive: true, force: true });
  else console.error(`Conformance evidence retained at ${evidence}`);
}
