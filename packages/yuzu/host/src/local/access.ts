/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmod, lstat, readdir, readFile, stat } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { FsError, type FsAccess, type FsRight, type FsRights } from '../port/fs.js';
import { join } from '../disk/path.js';
import { told, unlessMissing } from './errors.js';
import { mayWrite } from './mounts.js';
import { toHostPath } from './native-path.js';

const READ = 0o4;
const WRITE = 0o2;
const RUN = 0o1;

const rightOf = (bits: number): FsRight => (bits & WRITE ? 'write' : bits & READ ? 'read' : 'none');

/** A folder that may be read may be gone through too. */
const bitsOf = (right: FsRight, runs: boolean): number =>
  right === 'none' ? 0 : READ | (right === 'write' ? WRITE : 0) | (runs ? RUN : 0);

/** The name that a number has in `/etc/passwd` or `/etc/group`. */
async function nameIn(file: string, id: number): Promise<string> {
  const text = (await unlessMissing(readFile(file, 'utf8'))) ?? '';
  for (const line of text.split('\n')) {
    const [name, , number] = line.split(':');
    if (name && number === String(id)) return name;
  }
  return String(id);
}

export const readAccess = (path: string): Promise<FsAccess> =>
  told(path, async () => {
    const hostPath = toHostPath(path);
    const { uid, gid, mode } = await stat(hostPath);
    const me = userInfo();
    if (process.platform === 'win32') {
      const writable = await mayWrite(path);
      return {
        user: me.username,
        team: 'Users',
        owner: writable ? 'write' : 'read',
        group: 'read',
        others: 'read',
        runs: /\.(exe|cmd|bat|ps1|com)$/i.test(path),
        mayChange: false,
      };
    }
    const [owner, group] = await Promise.all([
      uid === me.uid ? me.username : nameIn('/etc/passwd', uid),
      gid === me.gid && process.platform === 'darwin'
        ? nameIn('/etc/group', gid).then((n) => (n === String(gid) ? 'staff' : n))
        : nameIn('/etc/group', gid),
    ]);
    return {
      user: owner,
      team: group,
      owner: rightOf(mode >> 6),
      group: rightOf(mode >> 3),
      others: rightOf(mode),
      runs: (mode & 0o111) !== 0,
      mayChange: me.uid === uid || me.uid === 0,
    };
  });

/**
 * Gives the rights to one thing, or to all that is in a folder as well. The bits above them, such as
 * the one that keeps the files of others in a shared folder, stay as they are. The owner always
 * keeps the way into the `fixed` places.
 */
export async function changeAccess(
  path: string,
  rights: FsRights,
  inside: boolean,
  fixed: ReadonlySet<string>,
): Promise<void> {
  if (process.platform === 'win32') {
    throw new FsError('protected', path, 'POSIX permissions cannot be changed on Windows.');
  }
  const give = async (at: string, first: boolean): Promise<void> => {
    const own = await stat(at);
    const folder = own.isDirectory();
    // Only the first one is told whether it runs: what lies in a folder keeps that.
    const runs = folder || (first ? rights.runs : (own.mode & 0o111) !== 0);
    const bits =
      (bitsOf(rights.owner, runs) << 6) |
      (bitsOf(rights.group, runs) << 3) |
      bitsOf(rights.others, runs);
    const mode = (own.mode & 0o7000) | bits;
    const open = folder && inside;
    // The way in is closed only after those inside have been reached.
    if (open && (own.mode & 0o700) !== 0o700) await chmod(at, own.mode | 0o700);
    if (open)
      for (const name of await readdir(at)) {
        const next = join(at, name);
        // A link leads elsewhere, where nobody asked for a change.
        if (!(await lstat(next)).isSymbolicLink()) await give(next, false);
      }
    await chmod(at, mode);
  };
  await told(path, async () => {
    if (fixed.has(path) && rights.owner !== 'write')
      throw new FsError('protected', path, 'The system needs this place.');
    const hostPath = toHostPath(path);
    const { uid } = await stat(hostPath);
    const me = userInfo().uid;
    if (me !== uid && me !== 0)
      throw new FsError('protected', path, 'Only its owner can change who may use it.');
    await give(hostPath, true);
  });
}
