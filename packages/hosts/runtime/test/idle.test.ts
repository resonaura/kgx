/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { Runtime, serviceAccess, type RuntimeMessage, type ServiceEntry } from '../src/index.js';

const entries: readonly ServiceEntry[] = [
  {
    name: 'test',
    properties: [],
    methods: [{ name: 'read' }],
    subscriptions: [{ name: 'before', awaited: true }],
  },
];
function runtime(host: object, send: (message: RuntimeMessage) => void) {
  return new Runtime({
    components: {},
    catalogue: 'idle-test',
    version: 'test',
    services: serviceAccess({ test: host }, entries),
    send,
    surfaces: () => {
      throw new Error('This service-only test must not mount a surface');
    },
  });
}
const call = { v: 1, type: 'service', id: 1, service: 'test', member: 'read' };

describe('runtime asynchronous completion', () => {
  it('waits for in-flight service calls and their outgoing replies', async () => {
    let finish: ((value: string) => void) | undefined;
    const result = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const messages: RuntimeMessage[] = [];
    const host = runtime({ read: () => result }, (message) => messages.push(message));
    host.receive(call);
    let idle = false;
    const waiting = host.whenIdle().then(() => {
      idle = true;
    });
    await Promise.resolve();
    expect(idle).toBe(false);
    expect(messages).toEqual([]);
    if (!finish) throw new Error('Missing service completion');
    finish('ready');
    await waiting;
    expect(messages).toEqual([{ v: 1, type: 'result', id: 1, value: 'ready' }]);
    await host.whenIdle();
    host.dispose();
  });

  it('keeps service rejections as protocol errors, and observes delivery failure', async () => {
    const messages: RuntimeMessage[] = [];
    const rejected = runtime(
      {
        read: async () => {
          throw new Error('service unavailable');
        },
      },
      (message) => messages.push(message),
    );
    rejected.receive(call);
    await rejected.whenIdle();
    expect(messages).toEqual([
      { v: 1, type: 'error', code: 'failed', id: 1, message: 'service unavailable' },
    ]);
    rejected.dispose();
    const failure = new Error('output closed');
    const broken = runtime({ read: async () => 'ready' }, () => {
      throw failure;
    });
    broken.receive(call);
    await expect(broken.whenIdle()).rejects.toBe(failure);
    await expect(broken.whenIdle()).rejects.toBe(failure);
    broken.dispose();
  });

  it('disposal releases awaited subscription replies so pending calls can finish', async () => {
    let before: (() => Promise<void> | undefined) | undefined;
    let unsubscribed = 0;
    const messages: RuntimeMessage[] = [];
    const host = runtime(
      {
        before: (listener: () => Promise<void> | undefined) => {
          before = listener;
          return () => {
            unsubscribed++;
          };
        },
        read: async () => {
          await before?.();
          return 'finished';
        },
      },
      (message) => messages.push(message),
    );
    host.receive({ v: 1, type: 'subscribe', id: 2, service: 'test', member: 'before' });
    host.receive(call);
    expect(
      messages.some((message) => message.type === 'stream' && message.reply !== undefined),
    ).toBe(true);
    host.dispose();
    await host.whenIdle();
    expect(unsubscribed).toBe(1);
    expect(messages.at(-1)).toEqual({ v: 1, type: 'result', id: 1, value: 'finished' });
  });
  it('ignores callbacks after unsubscribe/disposal and releases failed registrations', async () => {
    for (const failed of [false, true]) {
      let saved: (() => Promise<void> | undefined) | undefined;
      let pending: Promise<void> | undefined;
      let unsubscribed = 0;
      const messages: RuntimeMessage[] = [];
      const host = runtime(
        {
          before: (listener: () => Promise<void> | undefined) => {
            saved = listener;
            if (failed) {
              pending = listener();
              throw new Error('registration failed');
            }
            return () => {
              unsubscribed++;
            };
          },
        },
        (message) => messages.push(message),
      );
      host.receive({ v: 1, type: 'subscribe', id: 1, service: 'test', member: 'before' });
      if (failed) {
        await pending;
        expect(messages.at(-1)).toMatchObject({ type: 'error', message: 'registration failed' });
      } else host.receive({ v: 1, type: 'unsubscribe', id: 1 });
      expect(unsubscribed).toBe(failed ? 0 : 1);
      const count = messages.length;
      expect(saved?.()).toBeUndefined();
      expect(messages).toHaveLength(count);
      host.dispose();
      expect(saved?.()).toBeUndefined();
      expect(messages).toHaveLength(count);
    }
  });
});
