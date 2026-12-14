/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import {
  FrameSession,
  FrameDecoder,
  Runtime,
  encodeFrame,
  serviceAccess,
  type Value,
} from '../src/index.js';

function session(options: { failCleanup?: boolean; send?: (frame: Uint8Array) => void } = {}) {
  const messages: Value[] = [];
  const cleaned: string[] = [];
  const responses = new FrameDecoder((value) => messages.push(value));
  const framed = new FrameSession(
    (send) =>
      new Runtime({
        components: { Box: 'div' },
        version: 'test',
        catalogue: 'digest',
        send,
        surfaces: (id) => ({
          render: () => cleaned.push(`render:${id}`),
          update: () => cleaned.push(`update:${id}`),
          unmount: () => {
            cleaned.push(`unmount:${id}`);
            if (options.failCleanup) throw new Error('cleanup failed');
          },
        }),
      }),
    options.send ?? ((frame) => responses.push(frame)),
  );
  return { framed, messages, cleaned, responses };
}
const mount = { v: 1, type: 'mount', root: 'r', tree: { id: 'box', type: 'Box' } };

describe('portable framed runtime session', () => {
  it('drives the actual runtime through fragmented/coalesced bytes, including protocol errors', async () => {
    const host = session();
    const hello = encodeFrame({ v: 1, type: 'hello', catalogue: 'digest' });
    for (const byte of hello) host.framed.push(Uint8Array.of(byte));
    expect(host.messages[0]).toMatchObject({ type: 'hello', catalogue: 'digest' });
    const one = encodeFrame(mount);
    const two = encodeFrame({ v: 1, type: 'patch', root: 'missing', seq: 1, ops: [] });
    host.framed.push(Uint8Array.from([...one, ...two]));
    expect(host.messages[1]).toMatchObject({ type: 'ack', root: 'r', seq: 0 });
    expect(host.messages[2]).toMatchObject({ type: 'error', code: 'unknown-root' });
    host.framed.push(hello);
    expect(host.messages[3]).toMatchObject({ type: 'hello' });
    const ending = host.framed.end();
    expect(host.framed.end()).toBe(ending);
    await ending;
    host.responses.end();
    expect(host.cleaned).toEqual(['render:r', 'unmount:r']);
    host.framed.dispose();
    expect(host.cleaned).toHaveLength(2);
    expect(() => host.framed.push(hello)).toThrow('ended');
  });

  it('releases roots on malformed input/EOF and preserves cleanup errors', async () => {
    const host = session();
    host.framed.push(encodeFrame(mount));
    expect(() => host.framed.push(Uint8Array.of(0, 0, 0, 1, 0xc1))).toThrow('Invalid MessagePack');
    expect(host.cleaned).toContain('unmount:r');
    host.framed.dispose();
    const truncated = session();
    truncated.framed.push(encodeFrame(mount));
    truncated.framed.push(Uint8Array.of(0, 0));
    await expect(truncated.framed.end()).rejects.toMatchObject({ code: 'truncated' });
    expect(truncated.cleaned).toContain('unmount:r');
    const broken = session({ failCleanup: true });
    broken.framed.push(encodeFrame(mount));
    expect(() => broken.framed.push(Uint8Array.of(0, 0, 0, 1, 0xc1))).toThrow(AggregateError);
    expect(broken.cleaned).toEqual(['render:r', 'unmount:r']);
    broken.framed.dispose();
  });

  it('observes delivery failure and validates limits before creating a runtime', () => {
    const failed = new Error('send failed');
    const host = session({
      send: () => {
        throw failed;
      },
    });
    expect(() => host.framed.push(encodeFrame(mount))).toThrow(failed);
    expect(host.cleaned).toEqual(['render:r', 'unmount:r']);
    let created = false;
    expect(
      () =>
        new FrameSession(
          () => {
            created = true;
            throw new Error('Must not create');
          },
          () => {
            throw new Error('Must not send');
          },
          0,
        ),
    ).toThrow(RangeError);
    expect(created).toBe(false);
  });

  it('drains asynchronous replies on EOF and cancels delivery on forced disposal', async () => {
    for (const forced of [false, true]) {
      let complete: ((value: string) => void) | undefined;
      const pending = new Promise<string>((resolve) => {
        complete = resolve;
      });
      const messages: Value[] = [];
      const responses = new FrameDecoder((value) => messages.push(value));
      const framed = new FrameSession(
        (send) =>
          new Runtime({
            components: {},
            version: 'test',
            catalogue: 'digest',
            send,
            surfaces: () => {
              throw new Error('Service-only session');
            },
            services: serviceAccess({ test: { read: () => pending } }, [
              { name: 'test', properties: [], methods: [{ name: 'read' }], subscriptions: [] },
            ]),
          }),
        (frame) => responses.push(frame),
      );
      framed.push(encodeFrame({ v: 1, type: 'service', id: 1, service: 'test', member: 'read' }));
      const ending = framed.end();
      expect(messages).toEqual([]);
      expect(() => framed.push(encodeFrame(null))).toThrow('ended');
      if (forced) framed.dispose();
      if (!complete) throw new Error('Missing service completion');
      complete('ready');
      await ending;
      responses.end();
      expect(messages).toEqual(forced ? [] : [{ v: 1, type: 'result', id: 1, value: 'ready' }]);
      framed.dispose();
    }
  });
});
