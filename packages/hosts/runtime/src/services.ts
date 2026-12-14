/* SPDX-License-Identifier: Apache-2.0. */
// Platform services for the host: calls, value reads and subscriptions, each allowed by name
// from the catalogue. Anything the catalogue does not list is denied.
import { PROTOCOL_VERSION, ProtocolError, type RuntimeMessage, type Value } from './protocol.js';
import { toValues, toValue } from './values.js';

export interface ServiceAccess {
  /** The service root: an `AppHost` from `@kgx/app`, or a fake in tests. */
  readonly host: object;
  /** `service.member` names a host may call or read (`dialogs.files.open`, `platform.os`). */
  readonly calls: ReadonlySet<string>;
  /** `service.member` names a host may subscribe to; awaited listeners wait for `reply`. */
  readonly subscriptions: ReadonlyMap<string, { readonly awaited: boolean }>;
}

/** The parts of a catalogue service entry the runtime reads. */
export interface ServiceEntry {
  readonly name: string;
  readonly properties: readonly { readonly name: string }[];
  readonly methods: readonly { readonly name: string }[];
  readonly subscriptions: readonly { readonly name: string; readonly awaited: boolean }[];
}

/** What a host may reach on `host`: exactly the catalogue's members. */
export function serviceAccess(host: object, services: readonly ServiceEntry[]): ServiceAccess {
  const calls = new Set<string>();
  const subscriptions = new Map<string, { readonly awaited: boolean }>();
  for (const service of services) {
    for (const member of [...service.properties, ...service.methods])
      calls.add(`${service.name}.${member.name}`);
    for (const member of service.subscriptions)
      subscriptions.set(`${service.name}.${member.name}`, { awaited: member.awaited });
  }
  return { host, calls, subscriptions };
}

function errorMessage(error: unknown): string {
  if (error instanceof ProtocolError) return error.message;
  if (!(error instanceof Error)) return String(error);
  return error.name && error.name !== 'Error' ? `${error.name}: ${error.message}` : error.message;
}

interface Subscription {
  readonly unsubscribe: () => void;
  readonly replies: Set<number>;
}

export class Services {
  readonly #access: ServiceAccess | undefined;
  readonly #send: (message: RuntimeMessage) => void;
  readonly #subscriptions = new Map<number, Subscription>();
  readonly #replies = new Map<number, () => void>();
  #nextReply = 1;
  #disposed = false;

  constructor(access: ServiceAccess | undefined, send: (message: RuntimeMessage) => void) {
    this.#access = access;
    this.#send = send;
  }

  get available(): boolean {
    return this.#access !== undefined;
  }

  #target(service: string, member: string, allowed: boolean): { target: object; value: unknown } {
    const access = this.#access;
    if (!access || !allowed)
      throw new ProtocolError('denied', `${service}.${member} is not a catalogue service member`);
    let target: unknown = access.host;
    for (const segment of service.split('.')) {
      target =
        typeof target === 'object' && target !== null ? Reflect.get(target, segment) : undefined;
    }
    if (typeof target !== 'object' || target === null)
      throw new ProtocolError('failed', `this host has no ${service}`);
    return { target, value: Reflect.get(target, member) };
  }

  /** A call or a value read; the result or error arrives as a message with `id`. */
  async call(id: number, service: string, member: string, args: readonly Value[]): Promise<void> {
    try {
      const allowed = this.#access?.calls.has(`${service}.${member}`) ?? false;
      const { target, value } = this.#target(service, member, allowed);
      const result: unknown =
        typeof value === 'function' ? await Reflect.apply(value, target, args) : value;
      const data = toValue(result);
      if (data === undefined)
        throw new ProtocolError('failed', `${service}.${member} returned non-data`);
      this.#send({ v: PROTOCOL_VERSION, type: 'result', id, value: data });
    } catch (error) {
      const code = error instanceof ProtocolError ? error.code : 'failed';
      this.#send({ v: PROTOCOL_VERSION, type: 'error', code, message: errorMessage(error), id });
    }
  }

  /** Subscribes; each listener call is a `stream` message with the subscription's `id`. */
  subscribe(id: number, service: string, member: string): void {
    if (this.#disposed) throw new ProtocolError('failed', 'Services are disposed');
    if (this.#subscriptions.has(id))
      throw new ProtocolError('bad-message', `subscription ${id} exists`);
    const spec = this.#access?.subscriptions.get(`${service}.${member}`);
    const { target, value } = this.#target(service, member, spec !== undefined);
    if (typeof value !== 'function')
      throw new ProtocolError('failed', `${service}.${member} is not a call`);
    const replies = new Set<number>();
    let active = true;
    const listener = (...args: unknown[]): Promise<void> | undefined => {
      if (!active || this.#disposed) return undefined;
      const data = toValues(args);
      if (!spec?.awaited) {
        this.#send({ v: PROTOCOL_VERSION, type: 'stream', id, args: data });
        return undefined;
      }
      const reply = this.#nextReply++;
      replies.add(reply);
      const done = new Promise<void>((resolve) =>
        this.#replies.set(reply, () => {
          replies.delete(reply);
          resolve();
        }),
      );
      this.#send({ v: PROTOCOL_VERSION, type: 'stream', id, args: data, reply });
      return done;
    };
    try {
      const unsubscribe: unknown = Reflect.apply(value, target, [listener]);
      if (typeof unsubscribe !== 'function')
        throw new ProtocolError('failed', `${service}.${member} returned no unsubscribe`);
      this.#subscriptions.set(id, {
        unsubscribe: () => {
          active = false;
          Reflect.apply(unsubscribe, undefined, []);
        },
        replies,
      });
    } catch (error) {
      active = false;
      for (const reply of replies) this.reply(reply);
      throw error;
    }
    this.#send({ v: PROTOCOL_VERSION, type: 'result', id, value: null });
  }

  unsubscribe(id: number): void {
    const subscription = this.#subscriptions.get(id);
    if (!subscription) throw new ProtocolError('bad-message', `no subscription ${id}`);
    this.#subscriptions.delete(id);
    // A listener still waiting would hold the service (a quit) forever.
    for (const reply of subscription.replies) this.reply(reply);
    subscription.unsubscribe();
  }

  reply(id: number): void {
    const resolve = this.#replies.get(id);
    if (!resolve) throw new ProtocolError('bad-message', `no stream item waits for reply ${id}`);
    this.#replies.delete(id);
    resolve();
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    const errors: unknown[] = [];
    for (const id of this.#subscriptions.keys()) {
      try {
        this.unsubscribe(id);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Service listener cleanup failed');
  }
}
