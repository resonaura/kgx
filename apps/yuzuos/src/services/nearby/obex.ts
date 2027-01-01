/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DBusError, Variant, type DBusConnection } from '@kgx/platform-desktop';
import type { NearbyKind } from '@kgx/desktop';
import { fields, number, Service, text, texts } from '../bus.js';
import { insidePath } from './cpio.js';
import { cleanName, DeclinedError, NearbyError, type Desk, type Found, type Way } from './way.js';

const OBEX = 'org.bluez.obex';
const ROOT = '/org/bluez/obex';
const AGENT = '/org/yuzuos/NearbyAgent';
const TRANSFER = `${OBEX}.Transfer1`;
/** The mark of devices that take files. */
const PUSH = '00001105-0000-1000-8000-00805f9b34fb';
const DEVICE = 'org.bluez.Device1';
const ADAPTER = 'org.bluez.Adapter1';
const STEP_MS = 300;
/** A person has to see it, and to think; the line itself is slow as well. */
const ANSWER_MS = 90_000;

const KINDS: Readonly<Record<string, NearbyKind>> = {
  phone: 'phone',
  computer: 'computer',
  'audio-card': 'other',
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export interface ObexOptions {
  readonly session: DBusConnection;
  readonly system: DBusConnection;
  readonly desk: Desk;
  /** Files lie here while they come. */
  readonly cache: string;
}

/** Files over Bluetooth, as every telephone but those of Apple takes them. */
export async function openObex({ session, system, desk, cache }: ObexOptions): Promise<Way> {
  const obex = new Service(session, OBEX);
  const bluez = new Service(system, 'org.bluez');
  let found: readonly Found[] = [];
  let shown = false;
  let looking = false;
  let leave: (() => void) | undefined;
  let gone: AbortController | undefined;

  const read = async (): Promise<void> => {
    const [all] = await bluez.call('/', 'org.freedesktop.DBus.ObjectManager.GetManagedObjects');
    found = Object.entries(fields(all)).flatMap(([path, faces]) => {
      const device = fields(fields(faces)[DEVICE]);
      const name = cleanName(text(device.Alias));
      if (!texts(device.UUIDs).includes(PUSH) || name === '') return [];
      // Those that were met once are kept for good, also when they are far away.
      if (device.Connected !== true && device.Paired !== true && device.RSSI === undefined)
        return [];
      return [{ key: path, name, kind: KINDS[text(device.Icon)] ?? 'other' }];
    });
    desk.changed();
  };
  const adapters = async (member: 'StartDiscovery' | 'StopDiscovery'): Promise<void> => {
    const [all] = await bluez.call('/', 'org.freedesktop.DBus.ObjectManager.GetManagedObjects');
    for (const [path, faces] of Object.entries(fields(all)))
      if (fields(fields(faces)[ADAPTER]).Powered === true)
        await bluez.call(path, `${ADAPTER}.${member}`);
  };

  /** Follows one file until it is over. */
  const follow = async (
    path: string,
    signal: AbortSignal,
    moved: (bytes: number) => void,
  ): Promise<void> => {
    const cancel = (): void => {
      obex
        .call(path, `${TRANSFER}.Cancel`)
        .catch((error: unknown) => desk.report(`Bluetooth: ${String(error)}`));
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      for (;;) {
        // The service forgets a transfer soon after its end; an end that is not seen is no success.
        const now = await obex.properties(path, TRANSFER);
        const status = text(now.Status);
        moved(number(now.Transferred));
        if (status === 'complete') return;
        if (status === 'error')
          throw signal.aborted
            ? new NearbyError('It was stopped.')
            : new NearbyError('The device broke it off.');
        await wait(STEP_MS);
      }
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  };

  const take = async (transfer: string): Promise<string> => {
    const said = await obex.properties(transfer, TRANSFER);
    const name = text(said.Name) || text(said.Filename);
    const path = insidePath(name.split('/').at(-1) ?? '');
    if (!path) throw new DBusError(`${OBEX}.Error.Rejected`, 'The name is not good');
    const size = number(said.Size);
    const line = await obex.properties(text(said.Session), `${OBEX}.Session1`);
    const address = text(line.Destination).replaceAll(':', '_');
    const from = found.find(({ key }) => key.endsWith(address));
    gone = new AbortController();
    const taking = await desk.offer(
      {
        from: { name: from?.name ?? text(line.Destination), kind: from?.kind ?? 'other' },
        files: [{ name: path.join('/'), ...(size > 0 ? { size } : {}) }],
      },
      gone.signal,
    );
    if (!taking) throw new DBusError(`${OBEX}.Error.Rejected`, 'The person did not agree');
    await mkdir(cache, { recursive: true, mode: 0o700 });
    const here = join(cache, randomBytes(8).toString('hex'));
    follow(transfer, taking.signal, () => undefined)
      .then(async () => {
        await taking.file(path, createReadStream(here));
        taking.done();
      })
      .catch((error: unknown) =>
        taking.failed(error instanceof Error ? error.message : String(error)),
      )
      .finally(() =>
        rm(here, { force: true }).catch((error: unknown) => desk.report(String(error))),
      );
    return here;
  };
  const unexport = session.export(AGENT, {
    name: `${OBEX}.Agent1`,
    methods: {
      Release: { in: '', out: '', call: () => [] },
      Cancel: {
        in: '',
        out: '',
        call: () => {
          gone?.abort();
          return [];
        },
      },
      AuthorizePush: { in: 'o', out: 's', call: async ([path]) => [await take(text(path))] },
    },
  });

  return {
    way: 'bluetooth',
    show: async (on) => {
      if (on === shown) return;
      const member = on ? 'RegisterAgent' : 'UnregisterAgent';
      await obex.call(ROOT, `${OBEX}.AgentManager1.${member}`, 'o', [AGENT]);
      shown = on;
      if (on) await read();
    },
    look: async (on) => {
      if (on === looking) return;
      looking = on;
      if (on) {
        leave = await bluez.follow(read, desk.report, [
          ['org.freedesktop.DBus.ObjectManager', 'InterfacesAdded'],
          ['org.freedesktop.DBus.ObjectManager', 'InterfacesRemoved'],
        ]);
      } else leave?.();
      await adapters(on ? 'StartDiscovery' : 'StopDiscovery');
    },
    found: () => (looking ? found : []),
    send: async (key, what) => {
      const device = await bluez.properties(key, DEVICE);
      if (what.files.some(({ folder }) => folder))
        throw new NearbyError('Bluetooth takes files, but no folders.');
      const [line] = await obex.call(
        ROOT,
        `${OBEX}.Client1.CreateSession`,
        'sa{sv}',
        [text(device.Address), new Map([['Target', new Variant('s', 'opp')]])],
        ANSWER_MS,
      );
      const path = text(line);
      try {
        let before = 0;
        for (const file of what.files) {
          if (file.path === undefined) continue;
          const [transfer] = await obex.call(path, `${OBEX}.ObjectPush1.SendFile`, 's', [
            file.path,
          ]);
          await follow(text(transfer), what.signal, (bytes) => {
            // It moves when the other person has agreed; Bluetooth has no other word for that.
            if (bytes > 0) what.agreed();
            what.moved(before + bytes);
          }).catch((error: unknown) => {
            throw before === 0 && !what.signal.aborted ? new DeclinedError() : error;
          });
          before += file.size;
        }
      } finally {
        await obex
          .call(ROOT, `${OBEX}.Client1.RemoveSession`, 'o', [path])
          .catch((error: unknown) => desk.report(`Bluetooth: ${String(error)}`));
      }
    },
    stop: async () => {
      unexport();
      leave?.();
      if (looking) await adapters('StopDiscovery');
    },
  };
}
