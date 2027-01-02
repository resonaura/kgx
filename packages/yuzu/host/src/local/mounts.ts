/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, readdir, readFile, statfs } from 'node:fs/promises';
import { promisify } from 'node:util';
import { unlessMissing } from './errors.js';
import { listWindowsDrives, toHostPath, toPosixPath } from './native-path.js';

const execFileAsync = promisify(execFile);

export interface Mount {
  readonly path: string;
  /** `ext4`, `apfs`, `ntfs`, `vfat`, `cifs`, `fuse.sshfs`, … */
  readonly type: string;
  /** The device or the address: `/dev/sda1`, `//server/share`, `host:/folder`, `C:\`. */
  readonly source: string;
  readonly readOnly: boolean;
}

const plain = (text: string): string =>
  text.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8)));

/** Reads `/proc/self/mountinfo`. */
export const parseMounts = (text: string): readonly Mount[] =>
  text.split('\n').flatMap((line) => {
    const [before = '', after] = line.split(' - ');
    if (after === undefined) return [];
    const [, , , , path = '', options = ''] = before.split(' ');
    const [type = '', source = ''] = after.split(' ');
    return [
      {
        path: plain(path),
        type,
        source: plain(source),
        readOnly: options.split(',').includes('ro'),
      },
    ];
  });

/** Parses BSD / macOS `mount` output: `<source> on <path> (<type>, <opt1>, <opt2>)`. */
export const parseDarwinMounts = (text: string): readonly Mount[] =>
  text.split('\n').flatMap((line) => {
    const match = /^(.+?)\s+on\s+(.+?)\s+\(([^)]+)\)$/.exec(line.trim());
    if (!match) return [];
    const [, source = '', path = '', opts = ''] = match;
    const parts = opts.split(',').map((part) => part.trim());
    const [type = ''] = parts;
    return [
      {
        path,
        type,
        source,
        readOnly: parts.includes('read-only'),
      },
    ];
  });

/** File systems of the kernel itself, where a person keeps nothing. */
const INNER =
  /^(proc|sysfs|cgroup2?|devtmpfs|devpts|tmpfs|ramfs|securityfs|debugfs|tracefs|pstore|bpf|mqueue|hugetlbfs|configfs|fusectl|efivarfs|autofs|binfmt_misc|overlay|squashfs|nsfs|rpc_pipefs|devfs|fdesc|map|nullfs|fuse\.(portal|gvfsd-fuse|snapfuse))$/;

async function readDarwinMounts(): Promise<readonly Mount[]> {
  try {
    const { stdout } = await execFileAsync('mount', [], { timeout: 2000, encoding: 'utf8' });
    const mounts = parseDarwinMounts(stdout).filter(
      ({ path, type }) =>
        path.startsWith('/Volumes/') && !INNER.test(type) && !path.startsWith('/System/'),
    );
    if (mounts.length > 0) return mounts;
  } catch {
    // Fall back to direct `/Volumes` directory scan.
  }
  const names = (await unlessMissing(readdir('/Volumes'))) ?? [];
  return names.map((name) => ({
    path: `/Volumes/${name}`,
    type: 'apfs',
    source: `/Volumes/${name}`,
    readOnly: false,
  }));
}

async function readWindowsMounts(): Promise<readonly Mount[]> {
  const drives = await listWindowsDrives();
  return Promise.all(
    drives.map(async (drive) => {
      const host = toHostPath(drive, 'win32');
      const writable = await mayWrite(drive);
      return {
        path: toPosixPath(host, 'win32'),
        type: 'ntfs',
        source: host,
        readOnly: !writable,
      };
    }),
  );
}

/** The disks of this computer and those of the network that are there now, without the root. */
export async function readMounts(file?: string): Promise<readonly Mount[]> {
  if (file !== undefined) {
    const text = (await unlessMissing(readFile(file, 'utf8'))) ?? '';
    return parseMounts(text).filter(({ path, type }) => path !== '/' && !INNER.test(type));
  }
  if (process.platform === 'darwin') return readDarwinMounts();
  if (process.platform === 'win32') return readWindowsMounts();
  const text = (await unlessMissing(readFile('/proc/self/mountinfo', 'utf8'))) ?? '';
  return parseMounts(text).filter(({ path, type }) => path !== '/' && !INNER.test(type));
}

export const mayWrite = (folder: string): Promise<boolean> =>
  access(toHostPath(folder), constants.W_OK).then(
    () => true,
    () => false,
  );

/** How many bytes a person can still write there; the last ones are kept for the system. */
export async function spaceLeft(path: string): Promise<number> {
  const { bavail, bsize } = await statfs(toHostPath(path));
  return bavail * bsize;
}
