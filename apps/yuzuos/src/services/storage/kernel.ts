/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile, realpath, statfs } from 'node:fs/promises';
import { basename } from 'node:path';

/** One place where a file system is open. */
export interface KernelMount {
  readonly path: string;
  /** The part of the file system that is shown there: `/`, or `/home` of a Btrfs. */
  readonly root: string;
  readonly type: string;
  /** `dm-0`, `nvme0n1p2`; empty where no device of this computer is behind it. */
  readonly device: string;
  /** The subvolume of a Btrfs. */
  readonly subvolume?: string;
  readonly readOnly: boolean;
}

export interface Space {
  readonly bytes: number;
  readonly used: number;
  readonly free: number;
}

/** What the kernel knows and UDisks2 does not tell. */
export interface Kernel {
  readonly mounts: readonly KernelMount[];
  /** The devices that the running system needs, with all that lies under them. */
  readonly system: ReadonlySet<string>;
  /** False where it is not known what the system runs from. Then no inner disk may be touched. */
  readonly sure: boolean;
  /** The devices that a device lies on, down to the parts of the disks. */
  readonly under: (device: string) => ReadonlySet<string>;
  readonly space: (path: string) => Promise<Space | undefined>;
}

/** Where the files of the running system are. What a person opens is elsewhere. */
const OWN =
  /^\/(bin|boot|efi|etc|home|lib\d*|nix|opt|root|run(?!\/media\/)|sbin|srv|sysroot|tmp|usr|var)?(\/|$)/;
/** They are in memory, or show what another one has. */
const EMPTY =
  /^(proc|sysfs|cgroup2?|devtmpfs|devpts|tmpfs|ramfs|securityfs|debugfs|tracefs|pstore|bpf|mqueue|hugetlbfs|configfs|fusectl|efivarfs|autofs|binfmt_misc|nsfs|rpc_pipefs|squashfs|erofs|fuse\..*)$/;

const plain = (text: string): string =>
  text.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8)));

interface Line extends Omit<KernelMount, 'device'> {
  readonly source: string;
}

/** Reads `/proc/self/mountinfo`. */
export const readMountInfo = (text: string): readonly Line[] =>
  text.split('\n').flatMap((line) => {
    const [before = '', after] = line.split(' - ');
    if (after === undefined) return [];
    const [, , , root = '/', path = '', options = ''] = before.split(' ');
    const [type = '', source = '', more = ''] = after.split(' ');
    const subvolume = more.split(',').find((one) => one.startsWith('subvol='));
    return [
      {
        path: plain(path),
        root: plain(root),
        type,
        source: plain(source),
        readOnly: options.split(',').includes('ro'),
        ...(subvolume === undefined ? {} : { subvolume: plain(subvolume.slice(7)) }),
      },
    ];
  });

/** The folders of the kernel, which a test puts somewhere else. */
export interface KernelFolders {
  readonly proc: string;
  readonly sys: string;
}

const list = (folder: string): Promise<readonly string[]> => readdir(folder).catch(() => []);
const deviceOf = async (source: string): Promise<string> =>
  source.startsWith('/dev/') ? basename(await realpath(source).catch(() => source)) : '';

export async function readKernel(
  { proc, sys }: KernelFolders = { proc: '/proc', sys: '/sys' },
  home = '/home',
): Promise<Kernel> {
  const [info, swaps, blocks, pools] = await Promise.all([
    readFile(`${proc}/self/mountinfo`, 'utf8'),
    readFile(`${proc}/swaps`, 'utf8').catch(() => ''),
    list(`${sys}/class/block`),
    list(`${sys}/fs/btrfs`),
  ]);
  const mounts = await Promise.all(
    readMountInfo(info).map(async ({ source, ...line }) => ({
      ...line,
      device: await deviceOf(source),
    })),
  );
  const below = new Map(
    await Promise.all(
      blocks.map(async (name) => [name, await list(`${sys}/class/block/${name}/slaves`)] as const),
    ),
  );
  const under = (device: string): ReadonlySet<string> => {
    const found = new Set<string>();
    const walk = (name: string): void => {
      for (const one of below.get(name) ?? []) {
        if (found.has(one)) continue;
        found.add(one);
        walk(one);
      }
    };
    walk(device);
    return found;
  };
  // A Btrfs can lie on several disks, and its mount names only one of them.
  const shared = await Promise.all(pools.map((pool) => list(`${sys}/fs/btrfs/${pool}/devices`)));
  const needed = mounts.filter(
    ({ path, type }) => (OWN.test(path) || path === home) && !EMPTY.test(type),
  );
  const swapped = await Promise.all(
    swaps
      .split('\n')
      .slice(1)
      .map((line) => deviceOf(plain(line.split(/\s/)[0] ?? ''))),
  );
  const system = new Set<string>();
  const add = (device: string): void => {
    if (device === '' || system.has(device)) return;
    system.add(device);
    for (const one of under(device)) add(one);
    for (const pool of shared) if (pool.includes(device)) pool.forEach(add);
  };
  for (const { device } of needed) add(device);
  swapped.forEach(add);
  const root = mounts.findLast(({ path }) => path === '/');
  return {
    mounts,
    system,
    // Without a device behind it, as with ZFS, nothing says which disk the system is on.
    sure: root !== undefined && root.device !== '',
    under,
    space: async (path) => {
      const room = await statfs(path).catch(() => undefined);
      if (!room) return undefined;
      const { blocks: all, bfree, bavail, bsize } = room;
      return { bytes: all * bsize, used: (all - bfree) * bsize, free: bavail * bsize };
    },
  };
}
