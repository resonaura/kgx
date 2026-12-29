/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DiskFormat, DiskScheme, EraseWish } from '@kgx/desktop';
import { DBusError, Variant } from '@kgx/platform-desktop';
import { fields, text, type Properties, type Service } from '../bus.js';
import { FACE, pointsOf, type Place } from './topology.js';

const ROOT = '/org/freedesktop/UDisks2';
const OBJECTS = 'org.freedesktop.DBus.ObjectManager';
/** To make a file system on a large old disk, or to look through one, takes its time. */
const LONGEST_MS = 6 * 60 * 60_000;
export const MIB = 1024 * 1024;

/** What a part is for, as the map of the disk says it. */
const KINDS: Readonly<Record<DiskScheme, Readonly<Record<'linux' | 'common', string>>>> = {
  gpt: {
    linux: '0fc63daf-8483-4772-8e79-3d69d8477de4',
    common: 'ebd0a0a2-b9e5-4433-87c0-68b6b72699c7',
  },
  dos: { linux: '0x83', common: '0x07' },
};
const kindOf = (scheme: DiskScheme, { format, password }: EraseWish): string =>
  KINDS[scheme][password === undefined && isCommon(format) ? 'common' : 'linux'];
const isCommon = (format: DiskFormat): boolean => format === 'exfat' || format === 'vfat';

const run = promisify(execFile);
export type Run = (
  command: string,
  words: readonly string[],
  signal?: AbortSignal,
) => Promise<string>;
export const runTool: Run = async (command, words, signal) => {
  try {
    const { stdout } = await run(command, [...words], {
      env: { ...process.env, LC_ALL: 'C' },
      ...(signal ? { signal } : {}),
    });
    return stdout;
  } catch (error) {
    if (signal?.aborted) throw error;
    const said = error instanceof Error && 'stderr' in error ? text(error.stderr).trim() : '';
    throw new Error(said || `${command} did not work.`, { cause: error });
  }
};

/** What the service refuses, in words of our own where there are some. */
function told(error: unknown): unknown {
  if (!(error instanceof DBusError)) return error;
  const kind = error.type.split('.').at(-1) ?? '';
  if (kind.startsWith('NotAuthorized'))
    return new Error('You are not allowed to do this.', { cause: error });
  if (kind === 'DeviceBusy')
    return new Error('This disk is in use. Close the programs that have its files open.', {
      cause: error,
    });
  return error;
}

/** The deeds of UDisks2, which asks for the rights itself. */
export class Blocks {
  constructor(
    private readonly service: Service,
    private readonly run: Run,
  ) {}

  async objects(): Promise<Properties> {
    const [all] = await this.service.call(ROOT, `${OBJECTS}.GetManagedObjects`);
    return fields(all);
  }

  async call(
    path: string,
    member: string,
    signature = '',
    body: readonly unknown[] = [],
    options: ReadonlyMap<string, Variant> = new Map(),
  ): Promise<readonly unknown[]> {
    try {
      return await this.service.call(
        path,
        `${FACE}.${member}`,
        `${signature}a{sv}`,
        [...body, options],
        LONGEST_MS,
      );
    } catch (error) {
      throw told(error);
    }
  }

  async mount({ block, clear }: Place, password?: string, locked = false): Promise<string> {
    let own = clear ?? block;
    if (locked) {
      if (password === undefined) throw new Error('This disk opens only with a password.');
      const [opened] = await this.call(block, 'Encrypted.Unlock', 's', [password]).catch(
        (cause: unknown) => {
          throw cause instanceof Error && cause.message === 'You are not allowed to do this.'
            ? cause
            : new Error('This is not the password of the disk.', { cause });
        },
      );
      own = text(opened);
    }
    const [path] = await this.call(own, 'Filesystem.Mount');
    return text(path);
  }

  /** Closes a volume wherever it is open, and its lock after it. */
  async close({ block, clear }: Place): Promise<void> {
    const own = clear ?? block;
    let left = pointsOf(await this.objects(), own).length;
    while (left > 0) {
      await this.call(own, 'Filesystem.Unmount');
      const now = pointsOf(await this.objects(), own).length;
      if (now >= left)
        throw new Error('This disk is in use. Close the programs that have its files open.');
      left = now;
    }
    if (clear !== undefined) await this.call(block, 'Encrypted.Lock');
  }

  private format({ name, password }: EraseWish): ReadonlyMap<string, Variant> {
    return new Map([
      ['label', new Variant('s', name.trim())],
      ['take-ownership', new Variant('b', true)],
      ...(password === undefined
        ? []
        : ([
            ['encrypt.passphrase', new Variant('s', password)],
            ['encrypt.type', new Variant('s', 'luks2')],
          ] as const)),
    ]);
  }

  /** Makes a file system in the place of what a block device had. */
  async erase(block: string, wish: EraseWish, part: boolean): Promise<void> {
    await this.call(
      block,
      'Block.Format',
      's',
      [wish.format],
      new Map([
        ...this.format(wish),
        ['tear-down', new Variant('b', true)],
        ...(part ? ([['update-partition-type', new Variant('b', true)]] as const) : []),
      ]),
    );
  }

  /** Makes a new map of the parts, without any part in it. */
  async map(block: string, scheme: DiskScheme): Promise<void> {
    await this.call(
      block,
      'Block.Format',
      's',
      [scheme],
      new Map([['tear-down', new Variant('b', true)]]),
    );
  }

  /** Makes a part with a file system. A size of zero takes all the room that is left there. */
  async add(
    block: string,
    scheme: DiskScheme,
    start: number,
    bytes: number,
    wish: EraseWish,
  ): Promise<string> {
    const [made] = await this.call(
      block,
      'PartitionTable.CreatePartitionAndFormat',
      'ttssa{sv}s',
      [
        BigInt(start),
        BigInt(bytes),
        kindOf(scheme, wish),
        // Only the map of a new kind has names.
        scheme === 'gpt' ? wish.name.trim() : '',
        new Map(),
        wish.format,
      ],
      this.format(wish),
    );
    return text(made);
  }

  async remove(block: string): Promise<void> {
    await this.call(
      block,
      'Partition.Delete',
      '',
      [],
      new Map([['tear-down', new Variant('b', true)]]),
    );
  }

  /** Changes how large a part is, and its files keep their room: they go first, or come last. */
  async resize(place: Place, format: string, bytes: number, smaller: boolean): Promise<void> {
    const { block } = place;
    const wasOpen = pointsOf(await this.objects(), block).length > 0;
    // Btrfs changes only while it is open, and ext4 gets smaller only while it is not.
    if (format === 'btrfs') {
      if (!wasOpen) await this.mount(place);
    } else if (wasOpen) await this.close(place);
    const files = (size: number): Promise<unknown> =>
      this.call(block, 'Filesystem.Resize', 't', [BigInt(size)]);
    const part = (): Promise<unknown> => this.call(block, 'Partition.Resize', 't', [BigInt(bytes)]);
    if (smaller) {
      await files(bytes);
      await part();
    } else {
      await part();
      // Zero is all that there is.
      await files(0);
    }
    if (format === 'btrfs' && !wasOpen) await this.close(place);
    else if (format !== 'btrfs' && wasOpen) await this.mount(place);
  }

  /** Lets a file act as a disk. The service takes the file itself, not its name, so its tool does it. */
  async attach(path: string): Promise<string> {
    const said = await this.run('udisksctl', ['loop-setup', '--file', path]);
    const name = /\/dev\/(loop\d+)/.exec(said)?.[1];
    if (name === undefined)
      throw new Error('This file is not a disk image that can be opened here.');
    return `${ROOT}/block_devices/${name}`;
  }
  async detach(block: string): Promise<void> {
    await this.call(block, 'Loop.Delete');
  }

  async copy(from: string, to: string, signal: AbortSignal): Promise<void> {
    await this.run('cp', ['-a', '--reflink=auto', '--', `${from}/.`, to], signal);
  }
}
