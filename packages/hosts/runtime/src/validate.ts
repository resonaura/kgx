/* SPDX-License-Identifier: Apache-2.0. */
// Host messages arrive as decoded data from another program: checked here, field by field,
// before the runtime acts on them.
import {
  PROTOCOL_VERSION,
  ProtocolError,
  type HostMessage,
  type PatchOp,
  type Props,
  type Value,
  type WireNode,
} from './protocol.js';

const MAX_DEPTH = 64;

export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Plain data the codecs carry: no functions, class instances, cycles or non-finite numbers. */
export function isValue(value: unknown, depth = 0): value is Value {
  if (depth > MAX_DEPTH) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (value instanceof Uint8Array) return true;
  if (Array.isArray(value)) return value.every((item: unknown) => isValue(item, depth + 1));
  if (!isRecord(value)) return false;
  return Object.values(value).every((item) => isValue(item, depth + 1));
}

const fail = (message: string, op?: number): never => {
  throw new ProtocolError(op === undefined ? 'bad-message' : 'bad-op', message, op);
};

function text(record: Readonly<Record<string, unknown>>, key: string, op?: number): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0) fail(`"${key}" must be a string`, op);
  return String(value);
}

function integer(record: Readonly<Record<string, unknown>>, key: string, op?: number): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    fail(`"${key}" must be a non-negative integer`, op);
  return Number(value);
}

function strings(value: unknown, key: string, op?: number): readonly string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string'))
    fail(`"${key}" must be a list of strings`, op);
  return Array.isArray(value) ? value.map(String) : [];
}

function props(value: unknown, key: string, op?: number): Props {
  if (!isRecord(value) || !isValue(value)) return fail(`"${key}" must be a record of data`, op);
  return value;
}

function values(value: unknown, key: string, op?: number): readonly Value[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !isValue(value)) return fail(`"${key}" must be a list of data`, op);
  return value;
}

export function wireNode(value: unknown, op?: number, depth = 0): WireNode {
  if (depth > MAX_DEPTH) return fail('the tree is nested too deeply', op);
  if (!isRecord(value)) return fail('a node must be a record', op);
  const id = text(value, 'id', op);
  if (typeof value.text === 'string' && value.type === undefined) return { id, text: value.text };
  const type = text(value, 'type', op);
  const list = (items: unknown, key: string): readonly WireNode[] => {
    if (items === undefined) return [];
    if (!Array.isArray(items)) return fail(`"${key}" must be a list of nodes`, op);
    return items.map((item: unknown) => wireNode(item, op, depth + 1));
  };
  const slots: Record<string, readonly WireNode[]> = {};
  if (value.slots !== undefined) {
    if (!isRecord(value.slots)) return fail('"slots" must be a record', op);
    for (const [name, items] of Object.entries(value.slots)) slots[name] = list(items, name);
  }
  return {
    id,
    type,
    props: value.props === undefined ? {} : props(value.props, 'props', op),
    events: value.events === undefined ? [] : strings(value.events, 'events', op),
    ref: value.ref === true,
    children: list(value.children, 'children'),
    slots,
  };
}

function patchOp(value: unknown, op: number): PatchOp {
  if (!isRecord(value)) return fail('an op must be a record', op);
  switch (value.op) {
    case 'set':
      return { op: 'set', node: text(value, 'node', op), props: props(value.props, 'props', op) };
    case 'unset':
      return { op: 'unset', node: text(value, 'node', op), keys: strings(value.keys, 'keys', op) };
    case 'listen':
    case 'unlisten':
      return {
        op: value.op,
        node: text(value, 'node', op),
        events: strings(value.events, 'events', op),
      };
    case 'text':
      if (typeof value.text !== 'string') return fail('"text" must be a string', op);
      return { op: 'text', node: text(value, 'node', op), text: value.text };
    case 'insert':
      return {
        op: 'insert',
        parent: text(value, 'parent', op),
        ...(value.slot === undefined ? {} : { slot: text(value, 'slot', op) }),
        index: integer(value, 'index', op),
        node: wireNode(value.node, op),
      };
    case 'move':
      return { op: 'move', node: text(value, 'node', op), index: integer(value, 'index', op) };
    case 'remove':
      return { op: 'remove', node: text(value, 'node', op) };
    case 'replace':
      return { op: 'replace', node: text(value, 'node', op), with: wireNode(value.with, op) };
    default:
      return fail(`unknown op ${JSON.stringify(value.op)}`, op);
  }
}

/** The host message `value` holds, or a ProtocolError saying what is wrong with it. */
export function hostMessage(value: unknown): HostMessage {
  if (!isRecord(value)) return fail('a message must be a record');
  if (value.v !== PROTOCOL_VERSION)
    throw new ProtocolError('version', `protocol ${String(value.v)} is not ${PROTOCOL_VERSION}`);
  const v = PROTOCOL_VERSION;
  switch (value.type) {
    case 'hello':
      return {
        v,
        type: 'hello',
        ...(value.catalogue === undefined ? {} : { catalogue: text(value, 'catalogue') }),
      };
    case 'mount':
      return {
        v,
        type: 'mount',
        root: text(value, 'root'),
        tree: wireNode(value.tree),
        ...(value.window === undefined ? {} : { window: props(value.window, 'window') }),
      };
    case 'patch': {
      if (!Array.isArray(value.ops)) return fail('"ops" must be a list');
      const ops = value.ops.map((op: unknown, index) => patchOp(op, index));
      return { v, type: 'patch', root: text(value, 'root'), seq: integer(value, 'seq'), ops };
    }
    case 'window':
      return {
        v,
        type: 'window',
        root: text(value, 'root'),
        options: props(value.options, 'options'),
      };
    case 'unmount':
      return { v, type: 'unmount', root: text(value, 'root') };
    case 'call':
      return {
        v,
        type: 'call',
        id: integer(value, 'id'),
        root: text(value, 'root'),
        node: text(value, 'node'),
        method: text(value, 'method'),
        args: values(value.args, 'args'),
      };
    case 'service':
    case 'subscribe':
      return {
        v,
        type: value.type,
        id: integer(value, 'id'),
        service: text(value, 'service'),
        member: text(value, 'member'),
        args: values(value.args, 'args'),
      };
    case 'unsubscribe':
    case 'reply':
      return { v, type: value.type, id: integer(value, 'id') };
    default:
      return fail(`unknown message type ${JSON.stringify(value.type)}`);
  }
}
