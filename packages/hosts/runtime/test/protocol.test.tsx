// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */
import { act, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { describe, expect, it } from 'vitest';
import { fakeHost, settle } from './support.js';

const renders = new Map<string, number>();

function Box(props: {
  readonly label?: string;
  readonly tone?: string;
  readonly children?: ReactNode;
  readonly icon?: ReactNode;
}) {
  renders.set(props.label ?? '', (renders.get(props.label ?? '') ?? 0) + 1);
  return (
    <section data-label={props.label} data-tone={props.tone}>
      {props.icon ? <i>{props.icon}</i> : null}
      {props.children}
    </section>
  );
}

function Button(props: {
  readonly label: string;
  readonly onPress?: (
    event: Event,
    count: number,
    extra?: { readonly at: number; readonly skip?: number },
  ) => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => props.onPress?.(event.nativeEvent, 5, { at: 1, skip: undefined })}
    >
      {props.label}
    </button>
  );
}

interface FieldHandle {
  focus(): void;
  measure(): Promise<{ readonly width: number }>;
  element(): HTMLElement;
}

function Field(props: { readonly ref?: Ref<FieldHandle>; readonly value?: string }) {
  useImperativeHandle(props.ref, () => ({
    focus: () => undefined,
    measure: async () => ({ width: (props.value ?? '').length * 10 }),
    element: () => document.body,
  }));
  return <input readOnly value={props.value ?? ''} />;
}

function Broken(props: { readonly fail?: boolean }) {
  if (props.fail) throw new Error('cannot draw');
  return <p>fine</p>;
}

const components = { Box, Button, Field, Broken };

const tree = {
  id: 'a',
  type: 'Box',
  props: { label: 'root' },
  children: [
    { id: 'b', type: 'Box', props: { label: 'one' }, children: [{ id: 't', text: 'hello' }] },
    { id: 'c', type: 'Box', props: { label: 'two' } },
  ],
};

describe('UI protocol v1: hello', () => {
  it('answers with its versions and capabilities, and refuses another catalogue', () => {
    const host = fakeHost({ components });
    expect(host.send({ type: 'hello', catalogue: 'digest-1' })).toEqual([
      {
        v: 1,
        type: 'hello',
        protocol: 1,
        runtime: '0.0.0-test',
        catalogue: 'digest-1',
        capabilities: ['patch', 'refs', 'windows'],
      },
    ]);
    expect(host.send({ type: 'hello', catalogue: 'digest-2' })[0]).toMatchObject({
      type: 'error',
      code: 'catalogue',
    });
    host.runtime.receive({ v: 2, type: 'hello' });
    expect(host.messages.at(-1)).toMatchObject({ type: 'error', code: 'version' });
  });

  it('reports malformed messages with the context it could read, and never throws', () => {
    const host = fakeHost({ components });
    expect(host.send({ type: 'patch', root: 'x', seq: 1, ops: 'none' })).toEqual([
      {
        v: 1,
        type: 'error',
        code: 'bad-message',
        message: '"ops" must be a list',
        root: 'x',
        seq: 1,
      },
    ]);
    expect(host.send({ type: 'teleport' })[0]).toMatchObject({ code: 'bad-message' });
    expect(() => host.runtime.receive('nonsense')).not.toThrow();
    expect(
      host.send({
        type: 'mount',
        root: 'r',
        tree: { id: 'a', type: 'Box', props: { f: () => 1 } },
      })[0],
    ).toMatchObject({
      code: 'bad-message',
    });
  });
});

describe('UI protocol v1: trees', () => {
  it('mounts a tree into a window and acknowledges it as patch 0', () => {
    const host = fakeHost({ components });
    expect(host.send({ type: 'mount', root: 'main', tree, window: { title: 'Demo' } })).toEqual([
      { v: 1, type: 'ack', root: 'main', seq: 0 },
    ]);
    expect(host.html('main')).toBe(
      '<section data-label="root"><section data-label="one">hello</section><section data-label="two"></section></section>',
    );
    expect(host.surfaces.get('main')?.windows).toEqual([{ title: 'Demo' }]);
    host.send({ type: 'window', root: 'main', options: { title: 'Renamed' } });
    expect(host.surfaces.get('main')?.windows).toEqual([{ title: 'Demo' }, { title: 'Renamed' }]);
    expect(host.send({ type: 'mount', root: 'main', tree })[0]).toMatchObject({
      code: 'root-exists',
    });
  });

  it('refuses unknown component types and duplicate ids without creating the root', () => {
    const host = fakeHost({ components });
    const unknown = { id: 'a', type: 'Box', children: [{ id: 'b', type: 'Marquee' }] };
    expect(host.send({ type: 'mount', root: 'r', tree: unknown })[0]).toMatchObject({
      code: 'unknown-type',
      root: 'r',
    });
    const twice = { id: 'a', type: 'Box', children: [{ id: 'a', text: 'again' }] };
    expect(host.send({ type: 'mount', root: 'r', tree: twice })[0]).toMatchObject({
      code: 'duplicate-node',
    });
    expect(host.send({ type: 'patch', root: 'r', seq: 1, ops: [] })[0]).toMatchObject({
      code: 'unknown-root',
    });
    // Inherited names are not component types.
    expect(
      host.send({ type: 'mount', root: 'r', tree: { id: 'a', type: 'toString' } })[0],
    ).toMatchObject({ code: 'unknown-type' });
  });

  it('applies set, unset, text, insert, move, remove and replace', () => {
    const host = fakeHost({ components });
    host.send({ type: 'mount', root: 'r', tree });
    const ops = [
      { op: 'set', node: 'a', props: { tone: 'warm' } },
      { op: 'text', node: 't', text: 'bye' },
      {
        op: 'insert',
        parent: 'a',
        index: 0,
        node: { id: 'd', type: 'Box', props: { label: 'zero' } },
      },
      { op: 'move', node: 'c', index: 1 },
      { op: 'remove', node: 'b' },
      { op: 'insert', parent: 'c', slot: 'icon', index: 0, node: { id: 'i', text: '★' } },
      { op: 'replace', node: 'd', with: { id: 'e', type: 'Box', props: { label: 'new' } } },
    ];
    expect(host.send({ type: 'patch', root: 'r', seq: 1, ops })).toEqual([
      { v: 1, type: 'ack', root: 'r', seq: 1 },
    ]);
    expect(host.html('r')).toBe(
      '<section data-label="root" data-tone="warm"><section data-label="new"></section><section data-label="two"><i>★</i></section></section>',
    );
    host.send({
      type: 'patch',
      root: 'r',
      seq: 2,
      ops: [{ op: 'unset', node: 'a', keys: ['tone'] }],
    });
    expect(host.html('r')).toContain('<section data-label="root"><section');
  });

  it('applies a patch whole or not at all, and names the failing op', () => {
    const host = fakeHost({ components });
    host.send({ type: 'mount', root: 'r', tree });
    const before = host.html('r');
    const ops = [
      { op: 'set', node: 'a', props: { tone: 'cold' } },
      { op: 'remove', node: 'b' },
      { op: 'text', node: 'nowhere', text: 'x' },
    ];
    expect(host.send({ type: 'patch', root: 'r', seq: 1, ops })).toEqual([
      {
        v: 1,
        type: 'error',
        code: 'unknown-node',
        message: 'no node nowhere',
        root: 'r',
        seq: 1,
        op: 2,
      },
    ]);
    expect(host.html('r')).toBe(before);
    // The failed patch did not use up its sequence number; older numbers are refused.
    expect(host.send({ type: 'patch', root: 'r', seq: 1, ops: ops.slice(0, 2) })[0]).toMatchObject({
      type: 'ack',
    });
    expect(host.send({ type: 'patch', root: 'r', seq: 1, ops: [] })[0]).toMatchObject({
      code: 'stale-seq',
    });
    expect(
      host.send({ type: 'patch', root: 'r', seq: 2, ops: [{ op: 'remove', node: 'a' }] })[0],
    ).toMatchObject({ code: 'bad-op', op: 0 });
    expect(
      host.send({
        type: 'patch',
        root: 'r',
        seq: 2,
        ops: [{ op: 'move', node: 'c', index: 4 }],
      })[0],
    ).toMatchObject({ code: 'bad-op' });
  });

  it('renders again only the nodes a patch touched and their ancestors', () => {
    const host = fakeHost({ components });
    host.send({ type: 'mount', root: 'r', tree });
    renders.clear();
    host.send({
      type: 'patch',
      root: 'r',
      seq: 1,
      ops: [{ op: 'text', node: 't', text: 'again' }],
    });
    expect(Object.fromEntries(renders)).toEqual({ root: 1, one: 1 });
  });

  it('unmounts a root and its window', () => {
    const host = fakeHost({ components });
    host.send({ type: 'mount', root: 'r', tree });
    host.send({ type: 'unmount', root: 'r' });
    expect(host.surfaces.get('r')?.unmounted).toBe(true);
    expect(host.send({ type: 'mount', root: 'r', tree })[0]).toMatchObject({ type: 'ack' });
  });
});

describe('UI protocol v1: events, handles and failures', () => {
  it('sends callbacks the host listens to as events, without event objects', () => {
    const host = fakeHost({ components });
    host.send({
      type: 'mount',
      root: 'r',
      tree: { id: 'b', type: 'Button', props: { label: 'Go' }, events: ['onPress'] },
    });
    host.send({
      type: 'patch',
      root: 'r',
      seq: 3,
      ops: [{ op: 'set', node: 'b', props: { label: 'Go!' } }],
    });
    const button = host.surfaces.get('r')?.container.querySelector('button');
    act(() => button?.click());
    expect(host.messages.at(-1)).toEqual({
      v: 1,
      type: 'event',
      root: 'r',
      node: 'b',
      name: 'onPress',
      args: [5, { at: 1 }],
      seq: 3,
    });
    const count = host.messages.length;
    host.send({
      type: 'patch',
      root: 'r',
      seq: 4,
      ops: [{ op: 'unlisten', node: 'b', events: ['onPress'] }],
    });
    act(() => button?.click());
    expect(host.messages.length).toBe(count + 1); // the ack only
  });

  it('calls ref methods and returns their data', async () => {
    const host = fakeHost({ components });
    host.send({
      type: 'mount',
      root: 'r',
      tree: { id: 'f', type: 'Field', ref: true, props: { value: 'abc' } },
    });
    host.send({ type: 'call', id: 7, root: 'r', node: 'f', method: 'measure', args: [] });
    host.send({ type: 'call', id: 8, root: 'r', node: 'f', method: 'focus', args: [] });
    host.send({ type: 'call', id: 9, root: 'r', node: 'f', method: 'element', args: [] });
    host.send({ type: 'call', id: 10, root: 'r', node: 'f', method: 'constructor', args: [] });
    host.send({ type: 'call', id: 11, root: 'r', node: 'f', method: 'blur', args: [] });
    await settle();
    // Replies come as each call settles, not in the order they were asked.
    const replies = host.messages
      .filter((message) => 'id' in message)
      .sort((a, b) => ('id' in a && 'id' in b ? Number(a.id) - Number(b.id) : 0));
    expect(replies).toEqual([
      { v: 1, type: 'result', id: 7, value: { width: 30 } },
      { v: 1, type: 'result', id: 8, value: null },
      { v: 1, type: 'error', code: 'failed', message: 'element returned non-data', id: 9 },
      { v: 1, type: 'error', code: 'no-handle', message: "f's handle has no constructor", id: 10 },
      { v: 1, type: 'error', code: 'no-handle', message: "f's handle has no blur", id: 11 },
    ]);
  });

  it('refuses calls to nodes mounted without a handle', async () => {
    const host = fakeHost({ components });
    host.send({ type: 'mount', root: 'r', tree: { id: 'f', type: 'Field' } });
    host.send({ type: 'call', id: 1, root: 'r', node: 'f', method: 'focus', args: [] });
    await settle();
    expect(host.messages.at(-1)).toMatchObject({ type: 'error', code: 'no-handle', id: 1 });
  });

  it('reports a component that throws while rendering, and renders again on the next patch', () => {
    const host = fakeHost({ components });
    const silence = console.error;
    console.error = () => undefined;
    try {
      host.send({
        type: 'mount',
        root: 'r',
        tree: { id: 'x', type: 'Broken', props: { fail: true } },
      });
    } finally {
      console.error = silence;
    }
    expect(host.messages).toContainEqual({
      v: 1,
      type: 'error',
      code: 'render',
      message: 'cannot draw',
      root: 'r',
      seq: 0,
    });
    host.send({
      type: 'patch',
      root: 'r',
      seq: 1,
      ops: [{ op: 'set', node: 'x', props: { fail: false } }],
    });
    expect(host.html('r')).toBe('<p>fine</p>');
  });
});
