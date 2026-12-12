/* SPDX-License-Identifier: Apache-2.0. */
// UI protocol v1 (ADR 0006): what a host in another language and the runtime say to each other.
// Values are plain data; the codecs (MessagePack, JSON) carry them, bytes included.

export const PROTOCOL_VERSION = 1;

/** Data that crosses: what MessagePack can carry without extension types. */
export type Value =
  | null
  | boolean
  | number
  | string
  | Uint8Array
  | readonly Value[]
  | { readonly [key: string]: Value };

export type Props = Readonly<Record<string, Value>>;

export interface WireText {
  readonly id: string;
  readonly text: string;
}

/** A catalogue component. Ids come from the host and are unique within a root. */
export interface WireElement {
  readonly id: string;
  readonly type: string;
  readonly props?: Props;
  /** Callback props the host listens to (`onPress`); each firing is an `event` message. */
  readonly events?: readonly string[];
  /** Keep a handle for `call` (ref methods such as `focus`). */
  readonly ref?: boolean;
  readonly children?: readonly WireNode[];
  /** Element props (`icon`, `header`) by name. */
  readonly slots?: Readonly<Record<string, readonly WireNode[]>>;
}

export type WireNode = WireElement | WireText;

/** A patch applies all its ops or none. Nodes are named by id; `slot` defaults to children. */
export type PatchOp =
  | { readonly op: 'set'; readonly node: string; readonly props: Props }
  | { readonly op: 'unset'; readonly node: string; readonly keys: readonly string[] }
  | { readonly op: 'listen'; readonly node: string; readonly events: readonly string[] }
  | { readonly op: 'unlisten'; readonly node: string; readonly events: readonly string[] }
  | { readonly op: 'text'; readonly node: string; readonly text: string }
  | {
      readonly op: 'insert';
      readonly parent: string;
      readonly slot?: string;
      readonly index: number;
      readonly node: WireNode;
    }
  | { readonly op: 'move'; readonly node: string; readonly index: number }
  | { readonly op: 'remove'; readonly node: string }
  | { readonly op: 'replace'; readonly node: string; readonly with: WireNode };

interface Envelope {
  readonly v: number;
}

export type HostMessage = Envelope &
  (
    | { readonly type: 'hello'; readonly catalogue?: string }
    | {
        readonly type: 'mount';
        readonly root: string;
        readonly tree: WireNode;
        /** Options for the window the root renders in, passed to the surface. */
        readonly window?: Props;
      }
    | {
        readonly type: 'patch';
        readonly root: string;
        readonly seq: number;
        readonly ops: readonly PatchOp[];
      }
    | { readonly type: 'window'; readonly root: string; readonly options: Props }
    | { readonly type: 'unmount'; readonly root: string }
    | {
        readonly type: 'call';
        readonly id: number;
        readonly root: string;
        readonly node: string;
        readonly method: string;
        readonly args: readonly Value[];
      }
    | {
        readonly type: 'service' | 'subscribe';
        readonly id: number;
        /** Dotted for nested services: `dialogs.files`. */
        readonly service: string;
        readonly member: string;
        readonly args?: readonly Value[];
      }
    | { readonly type: 'unsubscribe'; readonly id: number }
    /** The host finished with a `stream` item that asked for a reply. */
    | { readonly type: 'reply'; readonly id: number }
  );

export type ErrorCode =
  | 'bad-message'
  | 'version'
  | 'catalogue'
  | 'unknown-root'
  | 'root-exists'
  | 'unknown-type'
  | 'unknown-node'
  | 'duplicate-node'
  | 'bad-op'
  | 'stale-seq'
  | 'render'
  | 'no-handle'
  | 'denied'
  | 'failed';

export type RuntimeMessage = Envelope &
  (
    | {
        readonly type: 'hello';
        readonly protocol: number;
        readonly runtime: string;
        /** The SHA-256 of the catalogue the runtime was built with. */
        readonly catalogue: string;
        readonly capabilities: readonly string[];
      }
    | { readonly type: 'ack'; readonly root: string; readonly seq: number }
    | {
        readonly type: 'event';
        readonly root: string;
        readonly node: string;
        readonly name: string;
        /** The callback's data arguments; event objects and functions are left out. */
        readonly args: readonly Value[];
        /** The last patch the root had applied; older than the host's latest means stale. */
        readonly seq: number;
      }
    | { readonly type: 'result'; readonly id: number; readonly value: Value }
    | {
        readonly type: 'stream';
        readonly id: number;
        readonly args: readonly Value[];
        /** Set when the service waits for the host: answer with `reply`. */
        readonly reply?: number;
      }
    | {
        readonly type: 'error';
        readonly code: ErrorCode;
        readonly message: string;
        readonly root?: string;
        readonly seq?: number;
        /** The failing op's index in the patch. */
        readonly op?: number;
        /** The `call`, `service` or `subscribe` that failed. */
        readonly id?: number;
      }
  );

/** A message the runtime refuses, with the code it reports. */
export class ProtocolError extends Error {
  override readonly name = 'ProtocolError';
  readonly code: ErrorCode;
  readonly op: number | undefined;

  constructor(code: ErrorCode, message: string, op?: number) {
    super(message);
    this.code = code;
    this.op = op;
  }
}
