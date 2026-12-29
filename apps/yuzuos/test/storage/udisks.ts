/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fakeBus } from '../../../../packages/platform/desktop/test/dbus/daemon.js';
import { Service } from '../../src/services/bus.js';
import type { Kernel, KernelMount } from '../../src/services/storage/kernel.js';
import { FACE } from '../../src/services/storage/topology.js';

export const GB = 1_000_000_000;
export const MIB = 1024 * 1024;
type Faces = Record<string, Record<string, Variant>>;
const bytes = (path: string): readonly number[] => [...Buffer.from(`${path}\0`)];

export interface Seed {
  readonly name: string;
  readonly size: number;
  readonly drive?: string;
  readonly type?: string;
  readonly label?: string;
  /** The disk that it is a part of, and where it begins there. */
  readonly on?: string;
  readonly offset?: number;
  readonly kind?: string;
  readonly table?: string;
  readonly mounted?: readonly string[];
  readonly behind?: string;
  readonly file?: string;
}
export const at = (name: string): string => `/org/freedesktop/UDisks2/block_devices/${name}`;

export function blockOf(seed: Seed): Faces {
  const { name, size, drive = '/', type = '', label = '', on, offset = 0, kind = '' } = seed;
  const { table, mounted = [], behind, file } = seed;
  const locked = type === 'crypto_LUKS';
  return {
    Block: {
      Device: new Variant('ay', bytes(`/dev/${name}`)),
      Size: new Variant('t', BigInt(size)),
      Drive: new Variant('o', drive),
      IdType: new Variant('s', type),
      IdUsage: new Variant('s', type === '' ? '' : 'filesystem'),
      IdLabel: new Variant('s', label),
      CryptoBackingDevice: new Variant('o', behind === undefined ? '/' : at(behind)),
    },
    ...(locked ? { Encrypted: {} } : {}),
    ...(/^(btrfs|ext4|exfat|vfat)$/.test(type)
      ? { Filesystem: { MountPoints: new Variant('aay', mounted.map(bytes)) } }
      : {}),
    ...(on === undefined
      ? {}
      : {
          Partition: {
            Table: new Variant('o', at(on)),
            Offset: new Variant('t', BigInt(offset)),
            Size: new Variant('t', BigInt(size)),
            Type: new Variant('s', kind),
          },
        }),
    ...(table === undefined ? {} : { PartitionTable: { Type: new Variant('s', table) } }),
    ...(file === undefined
      ? {}
      : {
          Loop: { BackingFile: new Variant('ay', bytes(file)), SetupByUID: new Variant('u', 1000) },
        }),
  };
}

export const mount = (
  device: string,
  path: string,
  more: Partial<KernelMount> = {},
): KernelMount => ({
  device,
  path,
  root: '/',
  type: 'ext4',
  readOnly: false,
  ...more,
});

export const kernelOf = (more: Partial<Kernel> = {}): Kernel => ({
  mounts: [],
  system: new Set(),
  sure: true,
  under: () => new Set(),
  space: async () => ({ bytes: 60 * GB, used: 10 * GB, free: 50 * GB }),
  ...more,
});

/** A service with disks that change as they are told to, as far as a test looks at it. */
export async function fakeDisks(
  seeds: readonly Seed[],
  drives: Readonly<Record<string, Record<string, Variant>>> = {},
) {
  const bus = await fakeBus();
  let blocks = [...seeds];
  const calls: (readonly [member: string, name: string, ...body: readonly unknown[]])[] = [];
  const change = (name: string, next: Partial<Seed>): void => {
    blocks = blocks.map((one) => (one.name === name ? { ...one, ...next } : one));
  };
  const refuse = new Map<string, string>();
  bus.daemon = ({ member = '', path = '', body = [] }) => {
    if (member === 'GetNameOwner') return { signature: 's', body: [':1.9'] };
    if (member === 'GetManagedObjects') {
      const faces = (given: Faces) =>
        new Map(
          Object.entries(given).map(([face, own]) => [
            `${FACE}.${face}`,
            new Map(Object.entries(own)),
          ]),
        );
      const objects = new Map([
        ...blocks.map((one) => [at(one.name), faces(blockOf(one))] as const),
        ...Object.entries(drives).map(([id, own]) => [id, faces({ Drive: own })] as const),
      ]);
      return { signature: 'a{oa{sa{sv}}}', body: [objects] };
    }
    const name = path.split('/').at(-1) ?? '';
    if (!['AddMatch', 'RemoveMatch', 'EnableModule'].includes(member))
      calls.push([member, name, ...body]);
    const refused = refuse.get(member);
    if (refused !== undefined) return { error: `${FACE}.Error.${refused}` };
    const none = { signature: '', body: [] };
    switch (member) {
      case 'Mount':
        change(name, { mounted: [`/run/media/ann/${name}`] });
        return { signature: 's', body: [`/run/media/ann/${name}`] };
      case 'Unmount':
        change(name, { mounted: [] });
        return none;
      case 'Check':
        return { signature: 'b', body: [true] };
      case 'Format': {
        const [type] = body;
        if (type === 'gpt' || type === 'dos') {
          blocks = blocks.filter(({ on }) => on !== name);
          change(name, { table: type, type: '' });
        } else change(name, { type: String(type), mounted: [] });
        return none;
      }
      case 'CreatePartitionAndFormat': {
        const [offset, size] = body;
        const made = `${name}${blocks.length}`;
        blocks.push({
          name: made,
          size: Number(size),
          offset: Number(offset),
          on: name,
          type: 'ext4',
        });
        return { signature: 'o', body: [at(made)] };
      }
      case 'Delete':
        blocks = blocks.filter((one) => one.name !== name);
        return none;
      default:
        return none;
    }
  };
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  const client = await DBusConnection.connect(socket, 1000);
  return {
    service: new Service(client, FACE),
    calls,
    refuse,
    change,
    mounts: (): readonly KernelMount[] =>
      blocks.flatMap(({ name, type = '', mounted = [] }) =>
        mounted.map((path) => mount(name, path, { type })),
      ),
    close: async () => {
      client.close();
      await bus.close();
    },
  };
}
