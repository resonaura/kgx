/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { constants } from 'node:fs';
import { access, readFile, statfs } from 'node:fs/promises';
import { unlessMissing } from './errors.js';

export interface Mount {
  readonly path: string;
  /** `ext4`, `vfat`, `cifs`, `fuse.sshfs`, … */
  readonly type: string;
  /** The device or the address: `/dev/sda1`, `//server/share`, `host:/folder`. */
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

/** File systems of the kernel itself, where a person keeps nothing. */
const INNER =
  /^(proc|sysfs|cgroup2?|devtmpfs|devpts|tmpfs|ramfs|securityfs|debugfs|tracefs|pstore|bpf|mqueue|hugetlbfs|configfs|fusectl|efivarfs|autofs|binfmt_misc|overlay|squashfs|nsfs|rpc_pipefs|fuse\.(portal|gvfsd-fuse|snapfuse))$/;

/** The disks of this computer and those of the network that are there now, without the root. */
export async function readMounts(file = '/proc/self/mountinfo'): Promise<readonly Mount[]> {
  const text = (await unlessMissing(readFile(file, 'utf8'))) ?? '';
  return parseMounts(text).filter(({ path, type }) => path !== '/' && !INNER.test(type));
}

export const mayWrite = (folder: string): Promise<boolean> =>
  access(folder, constants.W_OK).then(
    () => true,
    () => false,
  );

/** How many bytes a person can still write there; the last ones are kept for the system. */
export async function spaceLeft(path: string): Promise<number> {
  const { bavail, bsize } = await statfs(path);
  return bavail * bsize;
}
