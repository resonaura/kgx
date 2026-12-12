/* SPDX-License-Identifier: Apache-2.0. */
// One root's nodes by id. A patch runs against a draft and lands only when every op applied,
// so a failing op leaves the tree as the last acknowledged patch left it.
import { ProtocolError, type PatchOp, type Props, type WireNode } from './protocol.js';

export const CHILDREN = 'children';

export interface Parent {
  readonly id: string;
  readonly slot: string;
}

interface Shared {
  readonly id: string;
  readonly parent: Parent | null;
}

export interface TextState extends Shared {
  readonly kind: 'text';
  readonly text: string;
}

export interface ElementState extends Shared {
  readonly kind: 'element';
  readonly type: string;
  readonly props: Props;
  readonly events: readonly string[];
  readonly ref: boolean;
  /** Ordered ids per slot; `children` holds the positional children. */
  readonly slots: Readonly<Record<string, readonly string[]>>;
}

export type NodeState = TextState | ElementState;

/** What a patch touched: nodes to rebuild, and nodes that are gone. */
export interface Change {
  readonly changed: ReadonlySet<string>;
  readonly removed: ReadonlySet<string>;
}

class Draft {
  readonly #base: ReadonlyMap<string, NodeState>;
  readonly writes = new Map<string, NodeState | null>();
  readonly changed = new Set<string>();
  root: string;

  constructor(base: ReadonlyMap<string, NodeState>, root: string) {
    this.#base = base;
    this.root = root;
  }

  find(id: string): NodeState | undefined {
    const written = this.writes.get(id);
    if (written === null) return undefined;
    return written ?? this.#base.get(id);
  }

  get(id: string, op: number): NodeState {
    const node = this.find(id);
    if (!node) throw new ProtocolError('unknown-node', `no node ${id}`, op);
    return node;
  }

  element(id: string, op: number): ElementState {
    const node = this.get(id, op);
    if (node.kind !== 'element') throw new ProtocolError('bad-op', `${id} is text`, op);
    return node;
  }

  put(node: NodeState): void {
    this.writes.set(node.id, node);
    this.changed.add(node.id);
  }

  /** Adds `wire` and everything under it, below `parent`. */
  add(wire: WireNode, parent: Parent | null, op: number, valid: (type: string) => boolean): void {
    if (this.find(wire.id)) throw new ProtocolError('duplicate-node', `${wire.id} exists`, op);
    if ('text' in wire) {
      this.put({ kind: 'text', id: wire.id, parent, text: wire.text });
      return;
    }
    if (!valid(wire.type))
      throw new ProtocolError('unknown-type', `${wire.type} is not in the runtime`, op);
    const slots: Record<string, string[]> = {};
    const lists: [string, readonly WireNode[]][] = [
      [CHILDREN, wire.children ?? []],
      ...Object.entries(wire.slots ?? {}).filter(([name]) => name !== CHILDREN),
    ];
    // Put the element first so its children's duplicate checks see it.
    const element: ElementState = {
      kind: 'element',
      id: wire.id,
      parent,
      type: wire.type,
      props: wire.props ?? {},
      events: [...new Set(wire.events ?? [])],
      ref: wire.ref === true,
      slots,
    };
    this.put(element);
    for (const [slot, items] of lists) {
      slots[slot] = items.map((item) => item.id);
      for (const item of items) this.add(item, { id: wire.id, slot }, op, valid);
    }
  }

  /** Removes `id` and everything under it, without detaching it from its parent. */
  drop(id: string, op: number): void {
    const node = this.get(id, op);
    if (node.kind === 'element')
      for (const ids of Object.values(node.slots)) for (const child of ids) this.drop(child, op);
    this.writes.set(id, null);
    this.changed.delete(id);
  }

  /** Replaces `parent`'s list for `slot`. */
  list(parent: ElementState, slot: string, ids: readonly string[]): void {
    this.put({ ...parent, slots: { ...parent.slots, [slot]: ids } });
  }
}

export class Tree {
  readonly #nodes = new Map<string, NodeState>();
  #root: string;

  constructor(tree: WireNode, valid: (type: string) => boolean) {
    const draft = new Draft(this.#nodes, tree.id);
    draft.add(tree, null, 0, valid);
    for (const [id, node] of draft.writes) if (node) this.#nodes.set(id, node);
    this.#root = tree.id;
  }

  get root(): string {
    return this.#root;
  }

  get(id: string): NodeState | undefined {
    return this.#nodes.get(id);
  }

  /** Applies every op or, on the first failure, none; the error names the op. */
  apply(ops: readonly PatchOp[], valid: (type: string) => boolean): Change {
    const draft = new Draft(this.#nodes, this.#root);
    ops.forEach((op, index) => applyOp(draft, op, index, valid));
    const removed = new Set<string>();
    for (const [id, node] of draft.writes) {
      if (node) this.#nodes.set(id, node);
      else if (this.#nodes.delete(id)) removed.add(id);
    }
    this.#root = draft.root;
    return { changed: draft.changed, removed };
  }
}

function detach(draft: Draft, node: NodeState, op: number): void {
  if (!node.parent) throw new ProtocolError('bad-op', `${node.id} is the root`, op);
  const parent = draft.element(node.parent.id, op);
  const ids = parent.slots[node.parent.slot] ?? [];
  draft.list(
    parent,
    node.parent.slot,
    ids.filter((id) => id !== node.id),
  );
}

function applyOp(draft: Draft, op: PatchOp, index: number, valid: (type: string) => boolean): void {
  switch (op.op) {
    case 'set': {
      const node = draft.element(op.node, index);
      draft.put({ ...node, props: { ...node.props, ...op.props } });
      return;
    }
    case 'unset': {
      const node = draft.element(op.node, index);
      const props = { ...node.props };
      for (const key of op.keys) delete props[key];
      draft.put({ ...node, props });
      return;
    }
    case 'listen':
    case 'unlisten': {
      const node = draft.element(op.node, index);
      const events =
        op.op === 'listen'
          ? [...new Set([...node.events, ...op.events])]
          : node.events.filter((name) => !op.events.includes(name));
      draft.put({ ...node, events });
      return;
    }
    case 'text': {
      const node = draft.get(op.node, index);
      if (node.kind !== 'text') throw new ProtocolError('bad-op', `${op.node} is not text`, index);
      draft.put({ ...node, text: op.text });
      return;
    }
    case 'insert': {
      const slot = op.slot ?? CHILDREN;
      const parent = draft.element(op.parent, index);
      const ids = parent.slots[slot] ?? [];
      if (op.index > ids.length)
        throw new ProtocolError('bad-op', `index ${op.index} is past ${ids.length}`, index);
      draft.add(op.node, { id: parent.id, slot }, index, valid);
      draft.list(parent, slot, [...ids.slice(0, op.index), op.node.id, ...ids.slice(op.index)]);
      return;
    }
    case 'move': {
      const node = draft.get(op.node, index);
      if (!node.parent) throw new ProtocolError('bad-op', `${op.node} is the root`, index);
      const parent = draft.element(node.parent.id, index);
      const ids = (parent.slots[node.parent.slot] ?? []).filter((id) => id !== node.id);
      if (op.index > ids.length)
        throw new ProtocolError('bad-op', `index ${op.index} is past ${ids.length}`, index);
      draft.list(parent, node.parent.slot, [
        ...ids.slice(0, op.index),
        node.id,
        ...ids.slice(op.index),
      ]);
      return;
    }
    case 'remove': {
      const node = draft.get(op.node, index);
      detach(draft, node, index);
      draft.drop(node.id, index);
      return;
    }
    case 'replace': {
      const node = draft.get(op.node, index);
      const parent = node.parent;
      if (op.with.id !== node.id && draft.find(op.with.id))
        throw new ProtocolError('duplicate-node', `${op.with.id} exists`, index);
      const position = parent
        ? (draft.element(parent.id, index).slots[parent.slot] ?? []).indexOf(node.id)
        : -1;
      draft.drop(node.id, index);
      draft.add(op.with, parent, index, valid);
      if (!parent) {
        draft.root = op.with.id;
        return;
      }
      const owner = draft.element(parent.id, index);
      const ids = [...(owner.slots[parent.slot] ?? [])];
      ids[position] = op.with.id;
      draft.list(owner, parent.slot, ids);
      return;
    }
  }
}
