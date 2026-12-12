/* SPDX-License-Identifier: Apache-2.0. */
// The runtime side of UI protocol v1: roots of catalogue components the host describes and
// patches, their callbacks as events, ref calls, and platform services.
import {
  Component,
  createElement,
  type ElementType,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  PROTOCOL_VERSION,
  ProtocolError,
  type ErrorCode,
  type HostMessage,
  type Props,
  type RuntimeMessage,
  type Value,
} from './protocol.js';
import { Services, type ServiceAccess } from './services.js';
import { CHILDREN, Tree, type Change } from './tree.js';
import { hostMessage, isRecord } from './validate.js';
import { toValue, toValues } from './values.js';

/** Where a root renders: a window of the KGX engine, or a test container. */
export interface Surface {
  render(element: ReactElement): void;
  /** New options for the root's window. */
  update(options: Props): void;
  unmount(): void;
}

export type SurfaceFactory = (root: string, window: Props | undefined) => Surface;

export interface RuntimeOptions {
  /** Components by catalogue name. */
  readonly components: Readonly<Record<string, ElementType>>;
  readonly surfaces: SurfaceFactory;
  readonly send: (message: RuntimeMessage) => void;
  readonly services?: ServiceAccess;
  /** The runtime's version, and the SHA-256 of the catalogue it was built with. */
  readonly version: string;
  readonly catalogue: string;
}

interface Handle {
  current: unknown;
}

class Root {
  readonly id: string;
  readonly tree: Tree;
  readonly surface: Surface;
  readonly elements = new Map<string, ReactNode>();
  readonly callbacks = new Map<string, (...args: unknown[]) => undefined>();
  readonly handles = new Map<string, Handle>();
  seq = 0;

  constructor(id: string, tree: Tree, surface: Surface) {
    this.id = id;
    this.tree = tree;
    this.surface = surface;
  }
}

interface BoundaryProps {
  readonly report: (error: unknown) => void;
  readonly children: ReactNode;
}

interface BoundaryState {
  readonly failed: boolean;
  readonly child: ReactNode;
}

/** Reports a component that throws while rendering; the next patch renders again. */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, child: null };

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState,
  ): BoundaryState | null {
    return props.children === state.child ? null : { failed: false, child: props.children };
  }

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    this.props.report(error);
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

interface ErrorContext {
  readonly root?: string;
  readonly seq?: number;
  readonly op?: number;
  readonly id?: number;
}

const RESERVED = new Set(['key', 'ref', 'children']);

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class Runtime {
  readonly #options: RuntimeOptions;
  readonly #roots = new Map<string, Root>();
  readonly #services: Services;
  readonly #valid: (type: string) => boolean;

  constructor(options: RuntimeOptions) {
    this.#options = options;
    this.#services = new Services(options.services, options.send);
    this.#valid = (type) => Object.hasOwn(options.components, type);
  }

  #send(message: RuntimeMessage): void {
    this.#options.send(message);
  }

  #error(code: ErrorCode, text: string, context: ErrorContext): void {
    this.#send({ v: PROTOCOL_VERSION, type: 'error', code, message: text, ...context });
  }

  /** Handles one decoded host message; problems come back as `error` messages, never throws. */
  receive(raw: unknown): void {
    const context: { root?: string; seq?: number; id?: number } = {};
    if (isRecord(raw)) {
      if (typeof raw.root === 'string') context.root = raw.root;
      if (typeof raw.seq === 'number') context.seq = raw.seq;
      if (typeof raw.id === 'number') context.id = raw.id;
    }
    try {
      this.#handle(hostMessage(raw));
    } catch (error) {
      if (error instanceof ProtocolError)
        this.#error(error.code, error.message, {
          ...context,
          ...(error.op === undefined ? {} : { op: error.op }),
        });
      else this.#error('failed', message(error), context);
    }
  }

  #root(id: string): Root {
    const root = this.#roots.get(id);
    if (!root) throw new ProtocolError('unknown-root', `no root ${id}`);
    return root;
  }

  #handle(message: HostMessage): void {
    switch (message.type) {
      case 'hello': {
        if (message.catalogue !== undefined && message.catalogue !== this.#options.catalogue)
          throw new ProtocolError(
            'catalogue',
            `the host was generated from catalogue ${message.catalogue}, the runtime has ${this.#options.catalogue}`,
          );
        this.#send({
          v: PROTOCOL_VERSION,
          type: 'hello',
          protocol: PROTOCOL_VERSION,
          runtime: this.#options.version,
          catalogue: this.#options.catalogue,
          capabilities: [
            'patch',
            'refs',
            'windows',
            ...(this.#services.available ? ['services'] : []),
          ],
        });
        return;
      }
      case 'mount': {
        if (this.#roots.has(message.root))
          throw new ProtocolError('root-exists', `root ${message.root} exists`);
        let tree: Tree;
        try {
          tree = new Tree(message.tree, this.#valid);
        } catch (error) {
          // A mount has no ops; the tree's own error names what is wrong.
          if (error instanceof ProtocolError) throw new ProtocolError(error.code, error.message);
          throw error;
        }
        const root = new Root(
          message.root,
          tree,
          this.#options.surfaces(message.root, message.window),
        );
        this.#roots.set(message.root, root);
        this.#render(root);
        this.#send({ v: PROTOCOL_VERSION, type: 'ack', root: root.id, seq: 0 });
        return;
      }
      case 'patch': {
        const root = this.#root(message.root);
        if (message.seq <= root.seq)
          throw new ProtocolError('stale-seq', `patch ${message.seq} is not after ${root.seq}`);
        const change = root.tree.apply(message.ops, this.#valid);
        root.seq = message.seq;
        this.#invalidate(root, change);
        this.#render(root);
        this.#send({ v: PROTOCOL_VERSION, type: 'ack', root: root.id, seq: root.seq });
        return;
      }
      case 'window':
        this.#root(message.root).surface.update(message.options);
        return;
      case 'unmount': {
        const root = this.#root(message.root);
        this.#roots.delete(root.id);
        root.surface.unmount();
        return;
      }
      case 'call':
        void this.#call(
          message.id,
          this.#root(message.root),
          message.node,
          message.method,
          message.args,
        );
        return;
      case 'service':
        void this.#services.call(message.id, message.service, message.member, message.args ?? []);
        return;
      case 'subscribe':
        this.#services.subscribe(message.id, message.service, message.member);
        return;
      case 'unsubscribe':
        this.#services.unsubscribe(message.id);
        return;
      case 'reply':
        this.#services.reply(message.id);
        return;
    }
  }

  async #call(
    id: number,
    root: Root,
    node: string,
    method: string,
    args: readonly Value[],
  ): Promise<void> {
    try {
      const handle = root.handles.get(node)?.current;
      if (typeof handle !== 'object' || handle === null)
        throw new ProtocolError('no-handle', `${node} has no handle; mount it with ref: true`);
      const fn: unknown = method in Object.prototype ? undefined : Reflect.get(handle, method);
      if (typeof fn !== 'function')
        throw new ProtocolError('no-handle', `${node}'s handle has no ${method}`);
      const result = toValue(await Reflect.apply(fn, handle, args));
      if (result === undefined) throw new ProtocolError('failed', `${method} returned non-data`);
      this.#send({ v: PROTOCOL_VERSION, type: 'result', id, value: result });
    } catch (error) {
      const code = error instanceof ProtocolError ? error.code : 'failed';
      this.#error(code, message(error), { id });
    }
  }

  /** Drops the cached elements of changed nodes and of every ancestor above them. */
  #invalidate(root: Root, change: Change): void {
    for (const id of change.removed) {
      root.elements.delete(id);
      root.handles.delete(id);
      for (const key of root.callbacks.keys())
        if (key.startsWith(`${id}\n`)) root.callbacks.delete(key);
    }
    const seen = new Set<string>();
    for (const id of change.changed) {
      let current: string | undefined = id;
      while (current !== undefined && !seen.has(current)) {
        seen.add(current);
        root.elements.delete(current);
        current = root.tree.get(current)?.parent?.id;
      }
    }
  }

  #callback(root: Root, node: string, name: string): (...args: unknown[]) => undefined {
    const key = `${node}\n${name}`;
    let callback = root.callbacks.get(key);
    if (!callback) {
      callback = (...args: unknown[]) => {
        this.#send({
          v: PROTOCOL_VERSION,
          type: 'event',
          root: root.id,
          node,
          name,
          args: toValues(args),
          seq: root.seq,
        });
        return undefined;
      };
      root.callbacks.set(key, callback);
    }
    return callback;
  }

  #build(root: Root, id: string): ReactNode {
    const cached = root.elements.get(id);
    if (cached !== undefined) return cached;
    const node = root.tree.get(id);
    if (!node) return null;
    if (node.kind === 'text') {
      root.elements.set(id, node.text);
      return node.text;
    }
    const props: Record<string, unknown> = { key: node.id };
    for (const [name, value] of Object.entries(node.props))
      if (!RESERVED.has(name)) props[name] = value;
    for (const name of node.events) props[name] = this.#callback(root, node.id, name);
    if (node.ref) {
      let handle = root.handles.get(node.id);
      if (!handle) root.handles.set(node.id, (handle = { current: null }));
      props.ref = handle;
    }
    for (const [slot, ids] of Object.entries(node.slots)) {
      if (slot === CHILDREN) continue;
      const items = ids.map((child) => this.#build(root, child));
      props[slot] = items.length === 1 ? items[0] : items;
    }
    const children = (node.slots[CHILDREN] ?? []).map((child) => this.#build(root, child));
    const type = this.#options.components[node.type];
    const element = type === undefined ? null : createElement(type, props, ...children);
    root.elements.set(id, element);
    return element;
  }

  #render(root: Root): void {
    const report = (error: unknown) =>
      this.#error('render', message(error), { root: root.id, seq: root.seq });
    root.surface.render(
      createElement(Boundary, { report, children: this.#build(root, root.tree.root) }),
    );
  }

  /** Unsubscribes every service listener and unmounts every root. */
  dispose(): void {
    this.#services.dispose();
    for (const root of this.#roots.values()) root.surface.unmount();
    this.#roots.clear();
  }
}
