// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { fakeHost } from './support.js';

function fixture() {
  const callbacks: (() => void)[] = [];
  function Capture({ onPress }: { readonly onPress?: () => void }) {
    if (onPress) callbacks.push(onPress);
    return <button onClick={onPress}>Press</button>;
  }
  function Stack({ children }: { readonly children?: ReactNode }) {
    return <section>{children}</section>;
  }
  const host = fakeHost({ components: { Capture, Stack } });
  const callback = (): (() => void) => {
    const value = callbacks.at(-1);
    if (!value) throw new Error('No component callback was captured');
    return value;
  };
  return { ...host, callback };
}
const child = { id: 'n', type: 'Capture', events: ['onPress'] };

describe('component callback ownership', () => {
  it('does not let an old root callback target a newly mounted root with the same ids', () => {
    const host = fixture();
    host.send({ type: 'mount', root: 'r', tree: child });
    const old = host.callback();
    host.send({ type: 'unmount', root: 'r' });
    const before = host.messages.length;
    old();
    expect(host.messages).toHaveLength(before);
    host.send({ type: 'mount', root: 'r', tree: child });
    const current = host.callback();
    const count = host.messages.length;
    old();
    expect(host.messages).toHaveLength(count);
    current();
    expect(host.messages.at(-1)).toMatchObject({
      type: 'event',
      root: 'r',
      node: 'n',
      name: 'onPress',
      seq: 0,
    });
    expect(host.messages).toHaveLength(count + 1);
  });

  it('revokes removed-node callbacks even after the node id is inserted again', () => {
    const host = fixture();
    host.send({
      type: 'mount',
      root: 'r',
      tree: { id: 'parent', type: 'Stack', children: [child] },
    });
    const old = host.callback();
    host.send({ type: 'patch', root: 'r', seq: 1, ops: [{ op: 'remove', node: 'n' }] });
    const before = host.messages.length;
    old();
    expect(host.messages).toHaveLength(before);
    host.send({
      type: 'patch',
      root: 'r',
      seq: 2,
      ops: [{ op: 'insert', parent: 'parent', index: 0, node: child }],
    });
    const current = host.callback();
    const count = host.messages.length;
    old();
    expect(host.messages).toHaveLength(count);
    current();
    expect(host.messages.at(-1)).toMatchObject({ type: 'event', node: 'n', seq: 2 });
    expect(host.messages).toHaveLength(count + 1);
  });

  it('revokes an event subscription permanently and gives relisten a fresh callback', () => {
    const host = fixture();
    host.send({ type: 'mount', root: 'r', tree: child });
    const old = host.callback();
    host.send({
      type: 'patch',
      root: 'r',
      seq: 1,
      ops: [{ op: 'unlisten', node: 'n', events: ['onPress'] }],
    });
    const before = host.messages.length;
    old();
    expect(host.messages).toHaveLength(before);
    host.send({
      type: 'patch',
      root: 'r',
      seq: 2,
      ops: [{ op: 'listen', node: 'n', events: ['onPress'] }],
    });
    const current = host.callback();
    expect(current).not.toBe(old);
    const count = host.messages.length;
    old();
    expect(host.messages).toHaveLength(count);
    current();
    expect(host.messages.at(-1)).toMatchObject({ type: 'event', name: 'onPress', seq: 2 });
    expect(host.messages).toHaveLength(count + 1);
  });
  it('keeps callbacks active when an invalid patch rolls back its unlisten operation', () => {
    const host = fixture();
    host.send({ type: 'mount', root: 'r', tree: child });
    const current = host.callback();
    host.send({
      type: 'patch',
      root: 'r',
      seq: 1,
      ops: [
        { op: 'unlisten', node: 'n', events: ['onPress'] },
        { op: 'remove', node: 'missing' },
      ],
    });
    expect(host.messages.at(-1)).toMatchObject({ type: 'error' });
    const count = host.messages.length;
    current();
    expect(host.messages.at(-1)).toMatchObject({ type: 'event', name: 'onPress', seq: 0 });
    expect(host.messages).toHaveLength(count + 1);
  });
});
