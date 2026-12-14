/* SPDX-License-Identifier: Apache-2.0. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FrameDecoder, encodeFrame, type RuntimeMessage } from '@kgx/runtime';
import { operatingSystemOf } from '@kgx/app';

const executable = fileURLToPath(new URL('../dist/node/launch.js', import.meta.url));
function run(input: Uint8Array, args = ['--headless']) {
  const result = spawnSync(process.execPath, [executable, ...args], {
    input,
    timeout: 20_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  const messages: RuntimeMessage[] = [];
  const reader = new FrameDecoder((value) => messages.push(JSON.parse(JSON.stringify(value))));
  // Any diagnostic text leaking to stdout would fail this binary framing check.
  reader.push(result.stdout);
  reader.end();
  return { ...result, messages };
}
const frames = [
  { v: 1, type: 'hello' },
  {
    v: 1,
    type: 'mount',
    root: 'r',
    window: { width: 320, height: 180 },
    tree: { id: 'save', type: 'KgxButton', props: { id: 'save', label: 'Save' } },
  },
  {
    v: 1,
    type: 'patch',
    root: 'r',
    seq: 1,
    ops: [{ op: 'set', node: 'save', props: { label: 'Saved' } }],
  },
  { v: 1, type: 'window', root: 'r', options: { title: 'Headless has no chrome' } },
  { v: 1, type: 'service', id: 1, service: 'platform', member: 'os' },
  { v: 1, type: 'service', id: 3, service: 'clipboard', member: 'support' },
  { v: 1, type: 'call', id: 2, root: 'r', node: 'save', method: 'focus', args: [] },
  { v: 1, type: 'unmount', root: 'r' },
];
const stream = Buffer.concat(frames.map((value) => Buffer.from(encodeFrame(value))));
const good = run(stream);
assert.equal(good.status, 0, good.stderr.toString());
const hello = good.messages.find((value) => value.type === 'hello');
assert.ok(hello?.type === 'hello');
assert.equal(hello.capabilities.includes('windows'), false);
assert.equal(good.messages.filter((value) => value.type === 'ack').length, 2);
assert.ok(
  good.messages.some(
    (value) =>
      value.type === 'result' &&
      value.id === 1 &&
      value.value === operatingSystemOf(process.platform),
  ),
);
assert.ok(
  good.messages.some(
    (value) =>
      value.type === 'error' && value.code === 'failed' && value.message.includes('offscreen'),
  ),
);
assert.ok(
  good.messages.some(
    (value) => value.type === 'error' && value.id === 2 && value.code === 'no-handle',
  ),
);
assert.equal(
  good.messages.filter((value) => value.type === 'error' && value.code === 'render').length,
  0,
);
const support = good.messages.find((value) => value.type === 'result' && value.id === 3);
assert.ok(support?.type === 'result', 'AppHost support DTO did not cross the VM boundary');
assert.ok(typeof support.value === 'object' && support.value !== null);
assert.equal(Reflect.get(support.value, 'supported'), false);
assert.equal(typeof Reflect.get(support.value, 'reason'), 'string');

for (const input of [Uint8Array.of(0, 0), Uint8Array.of(0, 0, 0, 1, 0xc1)]) {
  const failed = run(Buffer.concat([Buffer.from(encodeFrame(frames[1])), input]));
  assert.equal(failed.status, 1);
  assert.match(failed.stderr.toString(), /EOF inside a frame|Invalid MessagePack frame/);
  assert.equal(failed.messages.filter((value) => value.type === 'ack').length, 1);
}
const usage = run(new Uint8Array(), []);
assert.equal(usage.status, 1);
assert.match(usage.stderr.toString(), /Usage:/);
console.log(
  'PASS native stdio child: framed stdout only, catalogue mount/patch, service/ref results, explicit offscreen limits, clean EOF and malformed-input exit',
);
