/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { Runtime, serviceAccess } from '../src/index.js';

describe('runtime transport teardown', () => {
  it('cleans every listener and root even when individual destructors fail', () => {
    const events: string[] = [];
    const host = new Runtime({
      components: { Box: 'div' },
      version: 'test',
      catalogue: 'cleanup',
      send: (message) => events.push(`message:${message.type}`),
      services: serviceAccess(
        {
          test: {
            bad: () => () => {
              events.push('unsubscribe:bad');
              throw new Error('bad listener');
            },
            good: () => () => {
              events.push('unsubscribe:good');
            },
          },
        },
        [
          {
            name: 'test',
            methods: [],
            properties: [],
            subscriptions: [
              { name: 'bad', awaited: false },
              { name: 'good', awaited: false },
            ],
          },
        ],
      ),
      surfaces: (id) => ({
        render: () => events.push(`render:${id}`),
        update: () => events.push(`update:${id}`),
        unmount: () => {
          events.push(`unmount:${id}`);
          if (id === 'bad') throw new Error('bad surface');
        },
      }),
    });
    for (const member of ['bad', 'good'])
      host.receive({
        v: 1,
        type: 'subscribe',
        id: member === 'bad' ? 1 : 2,
        service: 'test',
        member,
      });
    for (const root of ['bad', 'good'])
      host.receive({ v: 1, type: 'mount', root, tree: { id: 'box', type: 'Box' } });
    expect(() => host.dispose()).toThrow(AggregateError);
    expect(
      events.filter((event) => event.startsWith('unsubscribe:') || event.startsWith('unmount:')),
    ).toEqual(['unsubscribe:bad', 'unsubscribe:good', 'unmount:bad', 'unmount:good']);
    const before = events.length;
    host.dispose();
    expect(events).toHaveLength(before);
  });
  it('rejects reentrant creation during teardown and cannot reopen after disposal', () => {
    const messages: unknown[] = [];
    let created = 0;
    let subscriptions = 0;
    const host = new Runtime({
      components: { Box: 'div' },
      version: 'test',
      catalogue: 'cleanup',
      send: (message) => messages.push(message),
      services: serviceAccess(
        {
          test: {
            before: () => {
              subscriptions++;
              return () => {
                host.receive({ v: 1, type: 'subscribe', id: 2, service: 'test', member: 'before' });
                host.receive({
                  v: 1,
                  type: 'mount',
                  root: 'late',
                  tree: { id: 'late', type: 'Box' },
                });
              };
            },
          },
        },
        [
          {
            name: 'test',
            properties: [],
            methods: [],
            subscriptions: [{ name: 'before', awaited: false }],
          },
        ],
      ),
      surfaces: () => {
        created++;
        throw new Error('Disposed runtime must not create surfaces');
      },
    });
    host.receive({ v: 1, type: 'subscribe', id: 1, service: 'test', member: 'before' });
    host.dispose();
    host.dispose();
    expect(subscriptions).toBe(1);
    expect(created).toBe(0);
    expect(messages.slice(1)).toEqual([
      { v: 1, type: 'error', code: 'failed', message: 'Runtime is disposed', id: 2 },
      { v: 1, type: 'error', code: 'failed', message: 'Runtime is disposed', root: 'late' },
    ]);
    host.receive({ v: 1, type: 'hello' });
    expect(messages.at(-1)).toMatchObject({ type: 'error', message: 'Runtime is disposed' });
  });
});
