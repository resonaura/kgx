/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { constants } from 'node:fs';
import {
  access,
  chmod,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as joined } from 'node:path';
import type { Support } from '@kgx/app';
import { archiveName, stemOf } from '../archive/index.js';
import { placesOf } from '../disk/image.js';
import { checkName, folderOf, freeName, join, nameOf, split } from '../disk/path.js';
import {
  FsError,
  type FsConflict,
  type FsEntry,
  type FsPlaces,
  type FsRights,
  type FsService,
  type FsTrashed,
  type FsWatch,
} from '../port/fs.js';
import { changeAccess, readAccess } from './access.js';
import { pack, unpackInto } from './archive.js';
import { copyTree } from './copy.js';
import { codeOf, told, unlessMissing } from './errors.js';
import { mayWrite, readMounts, spaceLeft } from './mounts.js';
import { TagBook } from './tags.js';
import { Trash, type Thrown } from './trash.js';
import { watchFolder } from './watch.js';

export interface LocalFilesOptions {
  readonly home: string;
  /** `$XDG_DATA_HOME`; the wastebasket and the tags are there. */
  readonly data?: string;
  /** Places with other names than the usual ones, as `user-dirs.dirs` may have them. */
  readonly places?: Partial<FsPlaces>;
  readonly mounts?: () => Promise<readonly string[]>;
  readonly report?: (message: string) => void;
}

interface Undoable {
  readonly label: string;
  readonly back: () => Promise<void>;
}

const UNDO = 50;
/** What is in a file that is written over can be taken back up to this size. */
const MOST_KEPT = 64 * 1024 * 1024;
const norm = (path: string): string => `/${split(path).join('/')}`;
const within = (folder: string, path: string): boolean =>
  path === folder || path.startsWith(folder === '/' ? '/' : `${folder}/`);
const refused = (path: string): FsError =>
  new FsError('protected', path, 'This belongs to the system.');

/**
 * The files of this computer. A file is always whole: what is written or copied gets its name only
 * at the end. Changes go one after another.
 */
export class LocalFiles implements FsService {
  readonly support: Support = { supported: true };
  readonly places: FsPlaces;
  private readonly fixed: ReadonlySet<string>;
  private readonly tags: TagBook;
  private readonly bin: Trash;
  private readonly report: (message: string) => void;
  private queue: Promise<unknown> = Promise.resolve();
  private kept: Promise<string> | undefined;
  private count = 0;
  private readonly history: Undoable[] = [];
  private readonly watchers = new Set<{ readonly path: string; readonly tell: () => void }>();

  constructor({ home, data, places, mounts, report }: LocalFilesOptions) {
    const own = data ?? join(home, '.local/share');
    this.places = { ...placesOf(home), ...places };
    this.fixed = new Set(['/', ...Object.values(this.places)]);
    this.report = report ?? (() => undefined);
    this.tags = new TagBook(join(own, 'yuzu/tags.json'));
    this.bin = new Trash({
      home: join(own, 'Trash'),
      mounts: mounts ?? (async () => (await readMounts()).map(({ path }) => path)),
    });
  }

  readonly access = readAccess;
  readonly setAccess = (path: string, rights: FsRights, inside: boolean): Promise<void> =>
    changeAccess(path, rights, inside, this.fixed).finally(() => this.tell(norm(path)));
  async stat(path: string): Promise<FsEntry | null> {
    const at = norm(path);
    return told(at, async () => {
      if (!(await unlessMissing(lstat(at)))) return null;
      return this.entry(at, await this.tags.all());
    });
  }

  async list(path: string): Promise<readonly FsEntry[]> {
    const at = norm(path);
    return told(at, async () => {
      const [names, tags, open] = await Promise.all([readdir(at), this.tags.all(), mayWrite(at)]);
      const entries = await Promise.all(
        // What goes while the folder is read is not there any more.
        names.map((name) => unlessMissing(this.entry(join(at, name), tags, open))),
      );
      return entries
        .flatMap((entry) => entry ?? [])
        .toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    });
  }

  async read(path: string): Promise<Uint8Array> {
    const at = norm(path);
    return told(at, async () => new Uint8Array(await readFile(at)));
  }

  async space(path: string): Promise<number | null> {
    const at = norm(path);
    return told(at, () => spaceLeft(at));
  }

  async readText(path: string): Promise<string> {
    return new TextDecoder().decode(await this.read(path));
  }

  async tagged(tag: string): Promise<readonly FsEntry[]> {
    const [tags, thrown] = await told('/', () => Promise.all([this.tags.all(), this.bin.all()]));
    const paths = [...tags].flatMap(([path, own]) =>
      own.includes(tag) && !thrown.some((item) => within(item.path, path)) ? [path] : [],
    );
    const found = await Promise.all(paths.map((path) => this.stat(path).catch(() => null)));
    return found.flatMap((entry) => entry ?? []);
  }

  write(path: string, data: Uint8Array | string): Promise<FsEntry> {
    const bytes = typeof data === 'string' ? data : data.slice();
    return this.change(path, async (at) => {
      checkName(nameOf(at), at);
      // A link stays a link: what it leads to is written.
      const goal = (await unlessMissing(realpath(at))) ?? at;
      const old = await unlessMissing(stat(goal));
      if (old?.isDirectory() === true) throw new FsError('not-a-file', at, 'This is a folder.');
      const before = old && old.size <= MOST_KEPT ? await this.keep(goal) : undefined;
      if (old) await access(goal, constants.W_OK);
      await this.placed(goal, async (fresh) => {
        await writeFile(fresh, bytes, { flag: 'wx', flush: true });
        if (old) await chmod(fresh, old.mode);
      });
      if (!old) this.undoable(`write ${nameOf(at)}`, () => this.away(at));
      else if (before !== undefined)
        this.undoable(`write ${nameOf(at)}`, () =>
          this.placed(goal, (fresh) => copyFile(before, fresh)),
        );
      else this.history.length = 0;
      return at;
    });
  }

  makeFolder(path: string): Promise<FsEntry> {
    return this.change(path, async (at) => {
      for (const name of split(at)) checkName(name, at);
      const first = await mkdir(at, { recursive: true }).catch((error: unknown) => {
        if (codeOf(error) === 'ENOTDIR') throw new FsError('exists', at, 'A file is there.');
        throw error;
      });
      if (first !== undefined) this.undoable(`make ${nameOf(at)}`, () => this.away(first));
      return at;
    });
  }

  move(from: string, to: string, how: FsConflict = 'fail', watch?: FsWatch): Promise<FsEntry> {
    return this.change(from, async (at) => {
      this.changeable(at);
      const goal = await this.into(at, norm(to), how, true, async (free) => {
        if (free !== at) await this.carry(at, free, watch);
      });
      if (goal === at) return at;
      this.undoable(`move ${nameOf(at)}`, () => this.carry(goal, at));
      return goal;
    });
  }

  copy(from: string, to: string, how: FsConflict = 'fail', watch?: FsWatch): Promise<FsEntry> {
    return this.change(from, async (at) => {
      const goal = await this.into(at, norm(to), how, false, (free) =>
        this.placed(free, (fresh) => copyTree(at, fresh, watch)),
      );
      await this.tags.carry(at, goal, true);
      this.undoable(`copy ${nameOf(at)}`, () => this.away(goal));
      return goal;
    });
  }

  compress(paths: readonly string[], to: string): Promise<FsEntry> {
    return this.change(to, async (folder) => {
      const from = paths.map(norm);
      const goal = await freeIn(folder, archiveName(from.map(nameOf)));
      await this.placed(goal, (fresh) => pack(from, fresh));
      this.undoable(`compress ${nameOf(goal)}`, () => this.away(goal));
      return goal;
    });
  }

  extract(path: string, to: string): Promise<FsEntry> {
    return this.change(to, async (folder) => {
      const at = norm(path);
      let goal = folder;
      await this.staged(folder, async (fresh) => {
        await mkdir(fresh);
        await unpackInto(at, fresh);
        const [first, ...others] = await readdir(fresh);
        const one = first !== undefined && others.length === 0 ? first : undefined;
        goal = await freeIn(folder, one ?? stemOf(nameOf(at)));
        await rename(one === undefined ? fresh : join(fresh, one), goal);
      });
      this.undoable(`extract ${nameOf(at)}`, () => this.away(goal));
      return goal;
    });
  }

  setTags(path: string, tags: readonly string[]): Promise<FsEntry> {
    return this.change(path, async (at) => {
      await lstat(at);
      const before = (await this.tags.all()).get(at) ?? [];
      await this.tags.set(at, [...new Set(tags)]);
      this.undoable(`tag ${nameOf(at)}`, () => this.tags.set(at, before));
      return at;
    });
  }

  async remove(path: string): Promise<void> {
    await this.run(path, async (at) => {
      this.changeable(at);
      await lstat(at);
      await rm(at, { recursive: true });
      await this.tags.forget(at);
      this.history.length = 0;
    });
  }

  trash(path: string): Promise<FsTrashed> {
    return this.run(path, async (at) => {
      const thrown = await this.throwAway(at);
      this.undoable(`trash ${nameOf(at)}`, async () => {
        await this.back(thrown, at);
      });
      return this.lying(thrown);
    });
  }

  async trashed(): Promise<readonly FsTrashed[]> {
    return told('/', async () => {
      const all = await this.bin.all();
      const found = await Promise.all(all.map((item) => unlessMissing(this.lying(item))));
      return found.flatMap((item) => item ?? []);
    });
  }

  restore(id: string): Promise<FsEntry> {
    return this.change(id, async (at) => {
      const thrown = await this.bin.find(at);
      const folder = folderOf(thrown.origin);
      await mkdir(folder, { recursive: true });
      const goal = await freeIn(folder, nameOf(thrown.origin));
      await this.back(thrown, goal);
      this.undoable('restore', async () => {
        await this.throwAway(goal);
      });
      return goal;
    });
  }

  async discard(id: string): Promise<void> {
    await this.run(id, async (at) => this.erase(await this.bin.find(at)));
  }

  async emptyTrash(): Promise<void> {
    await this.run('/', async () => {
      for (const item of await this.bin.all()) await this.erase(item);
    });
  }

  undo(): Promise<string | null> {
    return this.run('/', async () => {
      const last = this.history.pop();
      if (!last) return null;
      const rest = [...this.history];
      await last.back();
      this.history.splice(0, this.history.length, ...rest);
      return last.label;
    });
  }

  /** Others' changes are told of the folder itself; those deeper only when this host made them. */
  watch(path: string, listener: () => void): () => void {
    const at = norm(path);
    const watcher = { path: at, tell: listener };
    this.watchers.add(watcher);
    let stop = (): void => undefined;
    try {
      stop = watchFolder(at, listener);
    } catch (error) {
      // Some disks tell of no changes, and those of this host are still told.
      this.report(`${at} is not watched: ${String(error)}`);
    }
    return () => {
      this.watchers.delete(watcher);
      stop();
    };
  }

  /** The copies that an undo would need. */
  async dispose(): Promise<void> {
    await this.queue.catch(() => undefined);
    this.watchers.clear();
    if (this.kept) await rm(await this.kept, { recursive: true, force: true });
  }

  private run<Result>(path: string, act: (at: string) => Promise<Result>): Promise<Result> {
    const next = this.queue
      .catch(() => undefined)
      .then(() => {
        const at = norm(path);
        return told(at, () => act(at));
      });
    this.queue = next;
    return next;
  }

  private change(path: string, act: (at: string) => Promise<string>): Promise<FsEntry> {
    return this.run(path, async (at) => {
      const goal = await act(at);
      this.tell(at, goal);
      return this.entry(goal, await this.tags.all());
    });
  }

  private tell(...paths: readonly string[]): void {
    for (const { path, tell } of this.watchers) if (paths.some((at) => within(path, at))) tell();
  }

  private undoable(label: string, back: () => Promise<void>): void {
    this.history.push({ label, back });
    if (this.history.length > UNDO) this.history.shift();
  }

  private changeable(path: string): void {
    for (const place of this.fixed) if (within(path, place)) throw refused(path);
  }

  private async entry(
    path: string,
    tags: ReadonlyMap<string, readonly string[]>,
    open?: boolean,
  ): Promise<FsEntry> {
    // A link that leads nowhere is shown as the link itself.
    const own = await lstat(path);
    const about = own.isSymbolicLink() ? await stat(path).catch(() => own) : own;
    const folder = about.isDirectory();
    return {
      path,
      name: nameOf(path),
      kind: folder ? 'folder' : 'file',
      created: about.birthtimeMs || about.ctimeMs,
      modified: about.mtimeMs,
      tags: tags.get(path) ?? [],
      protected: this.fixed.has(path) || !(open ?? (await mayWrite(folderOf(path)))),
      ...(folder ? {} : { size: about.size }),
      ...(own.isSymbolicLink() ? { link: true } : {}),
    };
  }

  private async lying({ path, origin, deleted }: Thrown): Promise<FsTrashed> {
    const entry = await this.entry(path, await this.tags.all(), true);
    return { id: path, origin, deleted, entry: { ...entry, name: nameOf(origin) } };
  }

  /** Lets `make` fill a hidden place beside `goal`, and gives it the name when it is whole. */
  private placed(goal: string, make: (fresh: string) => Promise<void>): Promise<void> {
    return this.staged(folderOf(goal), async (fresh) => {
      await make(fresh);
      await rename(fresh, goal);
    });
  }

  /** Gives `act` a hidden name in the folder, and clears away what is left there. */
  private async staged(folder: string, act: (fresh: string) => Promise<void>): Promise<void> {
    this.count += 1;
    const fresh = join(folder, `.yuzu-${process.pid}-${this.count}.part`);
    try {
      await act(fresh);
    } finally {
      await rm(fresh, { recursive: true, force: true });
    }
  }

  /** To another place, also on another disk, where the old one goes once the new one is whole. */
  private async carry(from: string, to: string, watch?: FsWatch): Promise<void> {
    await this.shift(from, to, watch);
    await this.tags.carry(from, to);
    this.tell(from, to);
  }

  private async shift(from: string, to: string, watch?: FsWatch): Promise<void> {
    try {
      await rename(from, to);
    } catch (error) {
      if (codeOf(error) !== 'EXDEV') throw error;
      await this.placed(to, (fresh) => copyTree(from, fresh, watch));
      await rm(from, { recursive: true });
    }
  }

  private async throwAway(path: string): Promise<Thrown> {
    this.changeable(path);
    const thrown = await this.bin.put(path, (to) => this.shift(path, to));
    await this.tags.carry(path, thrown.path);
    this.tell(path);
    return thrown;
  }

  private async erase(item: Thrown): Promise<void> {
    await rm(item.path, { recursive: true, force: true });
    await this.bin.forget(item);
    await this.tags.forget(item.path);
    this.history.length = 0;
  }

  private async away(path: string): Promise<void> {
    await this.throwAway(path);
  }

  private async back(thrown: Thrown, goal: string): Promise<void> {
    if (await unlessMissing(lstat(goal))) throw new FsError('exists', goal, 'This name is taken.');
    await mkdir(folderOf(goal), { recursive: true });
    await this.shift(thrown.path, goal);
    await this.tags.carry(thrown.path, goal);
    await this.bin.forget(thrown);
    this.tell(goal);
  }

  private async keep(path: string): Promise<string> {
    this.kept ??= mkdtemp(joined(tmpdir(), 'yuzu-undo-'));
    this.count += 1;
    const copy = join(await this.kept, String(this.count));
    await copyFile(path, copy, constants.COPYFILE_FICLONE);
    return copy;
  }

  /** Lets `act` bring something to its place, with the way made free as `conflict` says. */
  private async into(
    from: string,
    to: string,
    conflict: FsConflict,
    moving: boolean,
    act: (goal: string) => Promise<void>,
  ): Promise<string> {
    const put = async (goal: string): Promise<string> => {
      await act(goal);
      return goal;
    };
    const [own, folder] = [await lstat(from), folderOf(to)];
    checkName(nameOf(to), to);
    if (own.isDirectory() && from !== to && within(from, to))
      throw new FsError('invalid', to, 'A folder cannot go into itself.');
    if (!(await stat(folder)).isDirectory())
      throw new FsError('not-a-folder', folder, 'This is a file.');
    const there = await unlessMissing(lstat(to));
    // On some disks `a` and `A` are one name, and only its letters change.
    if (!there || (moving && there.ino === own.ino && there.dev === own.dev)) return put(to);
    if (conflict === 'fail') throw new FsError('exists', to, 'This name is taken.');
    if (conflict === 'keep-both') return put(await freeIn(folder, nameOf(to)));
    if (within(to, from))
      throw new FsError('invalid', to, 'A folder cannot be replaced by what is in it.');
    // Not for good: the person may have meant another one.
    const thrown = await this.throwAway(to);
    return put(to).catch(async (error: unknown) => {
      await this.back(thrown, to);
      throw error;
    });
  }
}

async function freeIn(folder: string, name: string): Promise<string> {
  const names = new Set(await readdir(folder));
  return join(
    folder,
    freeName(name, (one) => names.has(one)),
  );
}
