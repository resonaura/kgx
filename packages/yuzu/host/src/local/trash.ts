/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { lstat, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { FsError } from '../port/fs.js';
import { codeOf, unlessMissing } from './errors.js';

/** One wastebasket as the freedesktop.org Trash specification has it: `files` beside `info`. */
interface Bin {
  readonly folder: string;
  /** The top of its disk, which the paths in `info` start from; none for the one at home. */
  readonly top?: string;
}

export interface Thrown {
  /** Where it lies now. */
  readonly path: string;
  readonly origin: string;
  readonly deleted: number;
}

export interface TrashOptions {
  /** The wastebasket of the person: `$XDG_DATA_HOME/Trash`. */
  readonly home: string;
  /** The tops of the disks that are there now. */
  readonly mounts: () => Promise<readonly string[]>;
  readonly uid?: number;
  readonly now?: () => number;
}

const two = (part: number): string => String(part).padStart(2, '0');
/** In the time of the place, as the specification wants it. */
export function stamp(time: number): string {
  const at = new Date(time);
  const day = [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())].join('-');
  return `${day}T${[at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join(':')}`;
}

const encoded = (path: string): string => path.split('/').map(encodeURIComponent).join('/');
function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    // Some programs write the path as it is, also with a `%` in it.
    return path;
  }
}

/** The wastebaskets of a person: one at home, and one on every other disk. */
export class Trash {
  private readonly uid: number;
  private readonly now: () => number;

  constructor(private readonly options: TrashOptions) {
    this.uid = options.uid ?? process.getuid?.() ?? 0;
    this.now = options.now ?? Date.now;
  }

  /** Puts it away with `move`, and says where it lies. */
  async put(path: string, move: (to: string) => Promise<void>): Promise<Thrown> {
    const bin = await this.binFor(path);
    const [files, info] = [join(bin.folder, 'files'), join(bin.folder, 'info')];
    await mkdir(files, { recursive: true, mode: 0o700 });
    await mkdir(info, { recursive: true, mode: 0o700 });
    const deleted = Math.floor(this.now() / 1000) * 1000;
    const from = bin.top === undefined ? path : relative(bin.top, path);
    const text = `[Trash Info]\nPath=${encoded(from)}\nDeletionDate=${stamp(deleted)}\n`;
    const name = basename(path);
    for (let count = 1; ; count += 1) {
      const own = count === 1 ? name : `${name}.${count}`;
      const [note, to] = [join(info, `${own}.trashinfo`), join(files, own)];
      try {
        // The note is new, so two that throw away at once never take one name.
        await writeFile(note, text, { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if (codeOf(error) === 'EEXIST') continue;
        throw error;
      }
      try {
        if (await unlessMissing(lstat(to))) continue;
        await move(to);
      } catch (error) {
        await rm(note, { force: true });
        throw error;
      }
      return { path: to, origin: path, deleted };
    }
  }

  async all(): Promise<readonly Thrown[]> {
    const found = await Promise.all((await this.bins()).map((bin) => this.listed(bin)));
    return found.flat().toSorted((a, b) => b.deleted - a.deleted);
  }

  async find(path: string): Promise<Thrown> {
    const found = (await this.all()).find((item) => item.path === path);
    if (!found) throw new FsError('missing', path, 'This is not in the trash any more.');
    return found;
  }

  /** After the thing itself went somewhere. */
  async forget({ path }: Thrown): Promise<void> {
    await rm(join(dirname(dirname(path)), 'info', `${basename(path)}.trashinfo`), { force: true });
  }

  private async listed(bin: Bin): Promise<readonly Thrown[]> {
    let names: readonly string[];
    try {
      names = (await unlessMissing(readdir(join(bin.folder, 'files')))) ?? [];
    } catch (error) {
      const code = codeOf(error);
      // Skip foreign mount trash directories owned by root (e.g. /boot/efi) rather than failing all of Trash.
      if (bin.top !== undefined && (code === 'EACCES' || code === 'EPERM' || code === 'ENOTDIR')) {
        return [];
      }
      throw error;
    }
    return Promise.all(
      names.map(async (name) => {
        const note = join(bin.folder, 'info', `${name}.trashinfo`);
        const text = (await unlessMissing(readFile(note, 'utf8'))) ?? '';
        const from = decoded(/^Path=(.+)$/m.exec(text)?.[1] ?? '');
        const when = Date.parse(/^DeletionDate=(.+)$/m.exec(text)?.[1]?.trim() ?? '');
        return {
          path: join(bin.folder, 'files', name),
          // Without a note it can only go back to the top of its disk.
          origin: from.startsWith('/') ? from : join(bin.top ?? '/', from || name),
          deleted: Number.isNaN(when) ? 0 : when,
        };
      }),
    );
  }

  private async bins(): Promise<readonly Bin[]> {
    const tops = await this.options.mounts();
    return [
      { folder: this.options.home },
      ...tops.flatMap((top) => [
        { folder: join(top, '.Trash', String(this.uid)), top },
        { folder: join(top, `.Trash-${this.uid}`), top },
      ]),
    ];
  }

  private async binFor(path: string): Promise<Bin> {
    const home = { folder: this.options.home };
    await mkdir(home.folder, { recursive: true, mode: 0o700 });
    const [{ dev }, own] = await Promise.all([lstat(path), stat(home.folder)]);
    if (dev === own.dev) return home;
    let top = dirname(path);
    while (top !== '/' && (await stat(dirname(top))).dev === dev) top = dirname(top);
    // The administrator's folder for all counts only when nobody can put a trap into it.
    const shared = await unlessMissing(lstat(join(top, '.Trash')));
    return shared?.isDirectory() === true && (shared.mode & 0o1000) !== 0
      ? { folder: join(top, '.Trash', String(this.uid)), top }
      : { folder: join(top, `.Trash-${this.uid}`), top };
  }
}
