/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { number, Service, text } from '../bus.js';
import type { DBusConnection } from '@kgx/platform-desktop';

const NAME = 'org.freedesktop.Avahi';
const ANY = -1;
const MANY = 200;

export interface Nearby {
  /** What it is called in the network. */
  readonly instance: string;
  /** With the interface behind `%` where only that leads to it. */
  readonly address: string;
  readonly port: number;
  readonly facts: ReadonlyMap<string, string>;
}

/** Announces and finds services of the local network. */
export interface Announcer {
  readonly publish: (
    type: string,
    instance: string,
    port: number,
    facts: Readonly<Record<string, string>>,
  ) => Promise<() => Promise<void>>;
  readonly browse: (type: string, changed: (all: readonly Nearby[]) => void) => Promise<() => void>;
}

const bytesOf = (value: unknown): Buffer =>
  value instanceof Uint8Array
    ? Buffer.from(value)
    : Buffer.from(Array.isArray(value) ? value.map(number) : []);

function factsOf(value: unknown): ReadonlyMap<string, string> {
  const facts = new Map<string, string>();
  for (const one of Array.isArray(value) ? value : []) {
    const line = bytesOf(one).toString('utf8');
    const at = line.indexOf('=');
    if (at > 0) facts.set(line.slice(0, at).toLowerCase(), line.slice(at + 1));
  }
  return facts;
}

/** The names of the interfaces by their numbers, for addresses that mean something on one only. */
async function interfaceName(service: Service, index: number): Promise<string> {
  const [name] = await service.call('/', `${NAME}.Server.GetNetworkInterfaceNameByIndex`, 'i', [
    index,
  ]);
  return text(name);
}

export function openAvahi(bus: DBusConnection, report: (message: string) => void): Announcer {
  const service = new Service(bus, NAME);
  return {
    publish: async (type, instance, port, facts) => {
      const [group] = await service.call('/', `${NAME}.Server.EntryGroupNew`);
      const path = text(group);
      try {
        await service.call(path, `${NAME}.EntryGroup.AddService`, 'iiussssqaay', [
          ANY,
          ANY,
          0,
          instance,
          type,
          '',
          '',
          port,
          Object.entries(facts).map(([key, value]) => [...Buffer.from(`${key}=${value}`)]),
        ]);
        await service.call(path, `${NAME}.EntryGroup.Commit`);
      } catch (error) {
        await service
          .call(path, `${NAME}.EntryGroup.Free`)
          .catch((why: unknown) => report(String(why)));
        throw error;
      }
      return async () => {
        await service.call(path, `${NAME}.EntryGroup.Free`);
      };
    },
    browse: async (type, changed) => {
      const all = new Map<string, Nearby>();
      const pending = new Map<string, symbol>();
      let stopped = false;
      const tell = (): void => {
        if (!stopped) changed([...all.values()]);
      };
      const keyOf = (body: readonly unknown[]): string => body.slice(0, 3).map(String).join('/');
      const [made] = await service.call('/', `${NAME}.Server2.ServiceBrowserPrepare`, 'iissu', [
        ANY,
        ANY,
        type,
        '',
        0,
      ]);
      const path = text(made);
      const face = `${NAME}.ServiceBrowser`;
      const resolve = async (body: readonly unknown[]): Promise<void> => {
        // This computer is announced as well, and nobody sends to themself.
        const OWN = 8;
        const [index, protocol, instance, kind, domain, flags] = body;
        if (stopped || (number(flags) & OWN) !== 0 || all.size + pending.size >= MANY) return;
        const key = keyOf(body);
        const token = Symbol();
        pending.set(key, token);
        try {
          const reply = await service.call('/', `${NAME}.Server.ResolveService`, 'iisssiu', [
            index,
            protocol,
            instance,
            kind,
            domain,
            protocol,
            0,
          ]);
          const address = text(reply[7]);
          const scope = /^fe[89ab]/i.test(address)
            ? `%${await interfaceName(service, number(index))}`
            : '';
          if (stopped || pending.get(key) !== token) return;
          all.set(key, {
            instance: text(instance),
            address: address + scope,
            port: number(reply[8]),
            facts: factsOf(reply[9]),
          });
          tell();
        } finally {
          if (pending.get(key) === token) pending.delete(key);
        }
      };
      const stops: Array<() => Promise<void>> = [];
      const close = () => {
        stopped = true;
        pending.clear();
        Promise.all([...stops.map((stop) => stop()), service.call(path, `${face}.Free`)]).catch(
          (error: unknown) => report(`${type}: ${String(error)}`),
        );
      };
      try {
        stops.push(
          await bus.subscribe({ path, interface: face, member: 'ItemNew' }, (body) => {
            // One that has gone meanwhile has no address, and is no loss.
            resolve(body).catch((error: unknown) => report(`${type}: ${String(error)}`));
          }),
        );
        stops.push(
          await bus.subscribe({ path, interface: face, member: 'ItemRemove' }, (body) => {
            pending.delete(keyOf(body));
            if (all.delete(keyOf(body))) tell();
          }),
        );
        await service.call(path, `${face}.Start`);
        return close;
      } catch (error) {
        close();
        throw error;
      }
    },
  };
}
