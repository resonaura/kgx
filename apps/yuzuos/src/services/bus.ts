/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { DBusConnection, Variant } from '@kgx/platform-desktop';

const SYSTEM_BUS = '/run/dbus/system_bus_socket';

export async function systemBus(): Promise<DBusConnection> {
  const socket = connect({ path: SYSTEM_BUS });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('error', reject);
  });
  return DBusConnection.connect(socket, process.getuid?.() ?? 0);
}

export type Properties = Readonly<Record<string, unknown>>;

/** The value inside of variants, dictionaries as objects. */
export function plain(value: unknown): unknown {
  if (value instanceof Variant) return plain(value.value);
  if (value instanceof Map) {
    return Object.fromEntries([...value].map(([key, part]) => [String(key), plain(part)]));
  }
  return Array.isArray(value) ? value.map(plain) : value;
}

export const fields = (value: unknown): Properties =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
export const text = (value: unknown): string => (typeof value === 'string' ? value : '');
export const number = (value: unknown): number =>
  typeof value === 'number' ? value : typeof value === 'bigint' ? Number(value) : 0;
export const texts = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const BUS = 'org.freedesktop.DBus';
const PROPERTIES = 'org.freedesktop.DBus.Properties';
/** Services tell of one change in several signals. */
const SETTLE_MS = 60;

/** One service on a bus, read and called without the ceremony. */
export class Service {
  constructor(
    readonly bus: DBusConnection,
    readonly name: string,
  ) {}

  async call(
    path: string,
    member: string,
    signature = '',
    body: readonly unknown[] = [],
    timeoutMs?: number,
  ): Promise<readonly unknown[]> {
    const at = member.lastIndexOf('.');
    const reply = await this.bus.call({
      destination: this.name,
      path,
      interface: member.slice(0, at),
      member: member.slice(at + 1),
      signature,
      body,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    });
    return reply.map(plain);
  }

  async properties(path: string, face: string): Promise<Properties> {
    const [all] = await this.call(path, `${PROPERTIES}.GetAll`, 's', [face]);
    return fields(all);
  }

  async set(path: string, face: string, key: string, value: Variant): Promise<void> {
    await this.call(path, `${PROPERTIES}.Set`, 'ssv', [face, key, value]);
  }

  /**
   * Calls `read` now and after each change of the service, but not for each of many. Signals
   * come under the unique name of who sends them, so this follows the owner of the name, also
   * when the service starts anew.
   */
  async follow(
    read: () => Promise<void>,
    report: (message: string) => void,
    signals: readonly (readonly [face: string, member: string])[] = [],
  ): Promise<() => void> {
    const tell = (error: unknown): void => report(`${this.name}: ${String(error)}`);
    const all = [[PROPERTIES, 'PropertiesChanged'] as const, ...signals];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = Promise.resolve();
    let stops: readonly (() => Promise<void>)[] = [];
    let stopped = false;
    const then = (step: () => Promise<void>): void => {
      last = last.then(async () => (stopped ? undefined : step())).catch(tell);
    };
    const again = (): void => {
      timer ??= setTimeout(() => {
        timer = undefined;
        then(read);
      }, SETTLE_MS);
    };
    const leave = async (): Promise<void> => {
      const old = stops;
      stops = [];
      await Promise.all(old.map((stop) => stop()));
    };
    const listen = async (sender: string): Promise<void> => {
      await leave();
      stops = await Promise.all(
        all.map(([face, member]) => this.bus.subscribe({ sender, interface: face, member }, again)),
      );
    };
    const owners = await this.bus.subscribe(
      { interface: BUS, member: 'NameOwnerChanged', arg0: this.name },
      ([, , owner]) => {
        if (text(owner) === '') return;
        then(() => listen(text(owner)));
        again();
      },
    );
    const [owner] = await this.bus.call({
      destination: BUS,
      path: '/org/freedesktop/DBus',
      interface: BUS,
      member: 'GetNameOwner',
      signature: 's',
      body: [this.name],
    });
    await listen(text(owner));
    await read();
    return () => {
      stopped = true;
      clearTimeout(timer);
      Promise.all([owners(), leave()]).catch(tell);
    };
  }
}
