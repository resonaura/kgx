/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Support } from '@kgx/app';
import {
  FsError,
  type FsConflict,
  type FsEntry,
  type FsPlaces,
  type FsService,
  type FsTrashed,
} from '../port/fs.js';
import { buildImage, encode, placesOf, type BuiltImage, type DiskImage } from './image.js';
import { Draft, ROOT, TRASH, Tree, type DiskNode, type NodeChange } from './node.js';
import { checkName, folderOf, freeName, join, nameOf, split } from './path.js';
import { DISK_VERSION, mergeImage, readSaved, type SavedDisk } from './saved.js';
import type { DiskStorage } from './storage.js';

/** So many changes can be taken back. */
const UNDO = 50;

export interface VirtualDiskOptions {
  readonly storage: DiskStorage;
  readonly image: DiskImage;
  /** The folder of the person, which the image has to have. */
  readonly home: string;
  readonly now?: () => number;
  readonly newId?: () => string;
}

interface Undoable {
  readonly label: string;
  readonly changes: readonly NodeChange[];
}

interface Loaded {
  readonly tree: Tree;
  readonly image: BuiltImage;
  readonly gone: Set<string>;
}

/**
 * A disk of one tree of nodes, for hosts without files of their own. Operations go one after
 * another; each is kept in the storage as a whole before anyone sees it.
 */
export class VirtualDisk implements FsService {
  readonly support: Support = { supported: true };
  readonly places: FsPlaces;
  private readonly now: () => number;
  private readonly newId: () => string;
  private loaded: Promise<Loaded> | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly history: Undoable[] = [];
  /** Bytes of the image that were put into the storage as well. */
  private readonly stored = new Set<string>();
  private readonly watchers = new Set<{ readonly path: string; readonly listener: () => void }>();

  constructor(private readonly options: VirtualDiskOptions) {
    this.places = placesOf(options.home);
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? (() => crypto.randomUUID());
  }

  async stat(path: string): Promise<FsEntry | null> {
    const draft = await this.look();
    const node = find(draft, path);
    return node ? entryOf(draft, node) : null;
  }

  async list(path: string): Promise<readonly FsEntry[]> {
    const draft = await this.look();
    const folder = folderAt(draft, path);
    return draft
      .children(folder.id)
      .map((node) => entryOf(draft, node))
      .toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }

  async read(path: string): Promise<Uint8Array> {
    const node = nodeAt(await this.look(), path);
    if (node.kind !== 'file') throw new FsError('not-a-file', path, 'This is a folder.');
    if (node.bytes === undefined) return new Uint8Array();
    const { image } = await this.load();
    const bytes = image.bytes.get(node.bytes) ?? (await this.options.storage.bytes(node.bytes));
    if (!bytes) throw new FsError('failed', path, 'What is in this file is lost.');
    return bytes.slice();
  }

  async readText(path: string): Promise<string> {
    return new TextDecoder().decode(await this.read(path));
  }

  write(path: string, data: Uint8Array | string): Promise<FsEntry> {
    const bytes = encode(data).slice();
    const id = this.newId();
    return this.change(
      `write ${nameOf(path)}`,
      (draft) => {
        const parent = folderAt(draft, folderOf(path));
        const name = nameOf(path);
        checkName(name, path);
        const old = draft.child(parent.id, name);
        if (old?.kind === 'folder') throw new FsError('not-a-file', path, 'This is a folder.');
        if (old?.protected === true) throw refused(path);
        if (!old) mayWriteIn(parent, path);
        const now = this.now();
        const {
          pristine: _pristine,
          bytes: _bytes,
          ...rest
        } = old ?? {
          ...this.fresh(parent.id, name, 'file'),
        };
        const kept = bytes.length === 0 ? {} : { bytes: id };
        return draft.set({ ...rest, ...kept, size: bytes.length, modified: now });
      },
      bytes.length === 0 ? undefined : new Map([[id, bytes]]),
    );
  }

  makeFolder(path: string): Promise<FsEntry> {
    return this.change(`make ${nameOf(path)}`, (draft) => this.folders(draft, path));
  }

  move(from: string, to: string, conflict: FsConflict = 'fail'): Promise<FsEntry> {
    return this.change(`move ${nameOf(from)}`, (draft) => {
      const node = nodeAt(draft, from);
      if (node.protected === true || holdsProtected(draft, node)) throw refused(from);
      const place = this.target(draft, node, to, conflict, node.id);
      if (place.parent === node.parent && place.name === node.name) return node;
      const { pristine: _pristine, ...rest } = node;
      return draft.set({ ...rest, ...place });
    });
  }

  copy(from: string, to: string, conflict: FsConflict = 'fail'): Promise<FsEntry> {
    return this.change(`copy ${nameOf(from)}`, (draft) => {
      const node = nodeAt(draft, from);
      const place = this.target(draft, node, to, conflict);
      const clone = (source: DiskNode, parent: string, name: string): DiskNode => {
        const children = draft.children(source.id);
        const { pristine: _pristine, protected: _protected, ...rest } = source;
        const id = this.newId();
        const made = draft.set({ ...rest, id, parent, name, created: this.now() });
        for (const child of children) clone(child, id, child.name);
        return made;
      };
      return clone(node, place.parent, place.name);
    });
  }

  async tagged(tag: string): Promise<readonly FsEntry[]> {
    const draft = await this.look();
    return [...(await this.load()).tree.all()]
      .filter((node) => node.tags?.includes(tag) === true && draft.path(node) !== null)
      .map((node) => entryOf(draft, node));
  }

  setTags(path: string, tags: readonly string[]): Promise<FsEntry> {
    return this.change(`tag ${nameOf(path)}`, (draft) => {
      const { tags: _tags, ...rest } = nodeAt(draft, path);
      const own = [...new Set(tags)];
      return draft.set(own.length === 0 ? rest : { ...rest, tags: own });
    });
  }

  async remove(path: string): Promise<void> {
    await this.run((draft) => {
      const node = nodeAt(draft, path);
      if (node.protected === true || holdsProtected(draft, node)) throw refused(path);
      draft.delete(node.id);
      return node;
    });
  }

  async trash(path: string): Promise<FsTrashed> {
    const { node, draft } = await this.run(
      (next) => {
        const found = nodeAt(next, path);
        if (found.protected === true || holdsProtected(next, found)) throw refused(path);
        const origin = next.path(found) ?? path;
        return next.set({ ...found, parent: TRASH, origin, deleted: this.now() });
      },
      { label: `trash ${nameOf(path)}` },
    );
    return trashedOf(draft, node);
  }

  async trashed(): Promise<readonly FsTrashed[]> {
    const draft = await this.look();
    return draft
      .children(TRASH)
      .map((node) => trashedOf(draft, node))
      .toSorted((a, b) => b.deleted - a.deleted);
  }

  restore(id: string): Promise<FsEntry> {
    return this.change('restore', (draft) => {
      const node = draft.get(id);
      if (!node || node.parent !== TRASH)
        throw new FsError('missing', id, 'This is not in the trash any more.');
      const { origin = `/${node.name}`, deleted: _deleted, ...rest } = node;
      const parent = this.folders(draft, folderOf(origin));
      mayWriteIn(parent, origin);
      const name = freeName(nameOf(origin), (taken) => draft.child(parent.id, taken) !== undefined);
      return draft.set({ ...rest, parent: parent.id, name });
    });
  }

  async discard(id: string): Promise<void> {
    await this.run((draft) => {
      if (draft.get(id)?.parent !== TRASH)
        throw new FsError('missing', id, 'This is not in the trash any more.');
      draft.delete(id);
    });
  }

  async emptyTrash(): Promise<void> {
    await this.run((draft) => {
      for (const { id } of draft.children(TRASH)) draft.delete(id);
      return undefined;
    });
  }

  async undo(): Promise<string | null> {
    const { node } = await this.run(
      (draft) => {
        const last = this.history.at(-1);
        for (const { id, before } of last?.changes ?? []) {
          if (before) draft.set(before);
          else draft.delete(id);
        }
        return last?.label ?? null;
      },
      { history: () => this.history.slice(0, -1) },
    );
    return node;
  }

  watch(path: string, listener: () => void): () => void {
    const watcher = { path: `/${split(path).join('/')}`, listener };
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  }

  private load(): Promise<Loaded> {
    this.loaded ??= (async () => {
      const image = buildImage(this.options.image);
      const text = await this.options.storage.load();
      const saved = text === null ? undefined : readSaved(text);
      const tree = new Tree(saved ? mergeImage(image, saved) : image.nodes);
      return { tree, image, gone: new Set(saved?.gone) };
    })();
    this.loaded.catch(() => {
      this.loaded = undefined;
    });
    return this.loaded;
  }

  /** The disk after all that was asked of it before. */
  private async look(): Promise<Draft> {
    await this.queue.catch(() => undefined);
    return new Draft((await this.load()).tree);
  }

  private async change(
    label: string,
    act: (draft: Draft) => DiskNode,
    added?: ReadonlyMap<string, Uint8Array>,
  ): Promise<FsEntry> {
    const { node, draft } = await this.run(act, { label, added });
    return entryOf(draft, node);
  }

  /** What has no label cannot be taken back, and nothing before it can. */
  private run<Result>(
    act: (draft: Draft) => Result,
    {
      label,
      added = new Map(),
      history = (changes) =>
        label === undefined ? [] : [...this.history, { label, changes }].slice(-UNDO),
    }: {
      readonly label?: string;
      readonly added?: ReadonlyMap<string, Uint8Array>;
      readonly history?: (changes: readonly NodeChange[]) => readonly Undoable[];
    } = {},
  ): Promise<{ readonly node: Result; readonly draft: Draft }> {
    const next = this.queue
      .catch(() => undefined)
      .then(async () => {
        const { tree, image, gone } = await this.load();
        const draft = new Draft(tree);
        const node = act(draft);
        const changes = draft.changes();
        if (changes.length === 0) return { node, draft };
        const undoable = history(changes);
        const paths = pathsOf(new Draft(tree), draft, changes);
        await this.keep(tree, image, gone, changes, undoable, added);
        this.history.splice(0, this.history.length, ...undoable);
        this.tell(paths);
        return { node, draft: new Draft(tree) };
      });
    this.queue = next;
    return next;
  }

  private async keep(
    tree: Tree,
    image: BuiltImage,
    gone: Set<string>,
    changes: readonly NodeChange[],
    history: readonly Undoable[],
    added: ReadonlyMap<string, Uint8Array>,
  ): Promise<void> {
    const before = bytesIn([...tree.all()], this.history);
    const missing = new Set(gone);
    for (const { id, after } of changes) {
      if (after) missing.delete(id);
      else if (id.startsWith('image:')) missing.add(id);
    }
    tree.apply(changes);
    const nodes = [...tree.all()];
    const after = bytesIn(nodes, history);
    const saved: SavedDisk = { version: DISK_VERSION, nodes, gone: [...missing] };
    // The next version of the image may not have the bytes that a file of the person came with.
    const own = nodes.flatMap(({ bytes: id, pristine, protected: kept }) => {
      if (id === undefined || pristine === true || kept === true || this.stored.has(id)) return [];
      const bytes = image.bytes.get(id);
      return bytes ? [[id, bytes] as const] : [];
    });
    const dropped = [...before].filter((id) => !after.has(id));
    try {
      await this.options.storage.commit({
        tree: JSON.stringify(saved),
        added: new Map([...added, ...own]),
        dropped,
      });
    } catch (error) {
      tree.apply(changes.map(({ id, before: was, after: is }) => ({ id, before: is, after: was })));
      const full = error instanceof Error && error.name === 'QuotaExceededError';
      throw new FsError(
        full ? 'full' : 'failed',
        '/',
        full ? 'The disk is full.' : 'The change could not be kept.',
        { cause: error },
      );
    }
    for (const [id] of own) this.stored.add(id);
    for (const id of dropped) this.stored.delete(id);
    gone.clear();
    for (const id of missing) gone.add(id);
  }

  private tell(paths: ReadonlySet<string>): void {
    for (const { path, listener } of this.watchers) {
      const inside = path === '/' ? '/' : `${path}/`;
      if ([...paths].some((changed) => changed === path || changed.startsWith(inside))) listener();
    }
  }

  private fresh(parent: string, name: string, kind: DiskNode['kind']): DiskNode {
    const now = this.now();
    return { id: this.newId(), parent, name, kind, created: now, modified: now, size: 0 };
  }

  private folders(draft: Draft, path: string): DiskNode {
    let at = draft.get(ROOT);
    let way = '/';
    for (const name of split(path)) {
      if (!at) break;
      way = join(way, name);
      const next = draft.child(at.id, name);
      if (next && next.kind !== 'folder') throw new FsError('exists', way, 'A file is there.');
      if (!next) {
        checkName(name, way);
        mayWriteIn(at, way);
      }
      at = next ?? draft.set(this.fresh(at.id, name, 'folder'));
    }
    if (!at) throw new FsError('failed', path, 'The disk has no root.');
    return at;
  }

  /** Where `node` goes, with the way made free as `conflict` says. */
  private target(
    draft: Draft,
    node: DiskNode,
    to: string,
    conflict: FsConflict,
    self?: string,
  ): { readonly parent: string; readonly name: string } {
    const parent = folderAt(draft, folderOf(to));
    const name = nameOf(to);
    checkName(name, to);
    if (parent.id !== node.parent || self === undefined) mayWriteIn(parent, to);
    for (let at: DiskNode | undefined = parent; at; at = above(draft, at)) {
      if (at.id === node.id) throw new FsError('invalid', to, 'A folder cannot go into itself.');
    }
    const there = draft.child(parent.id, name);
    if (!there || there.id === self) return { parent: parent.id, name };
    if (conflict === 'keep-both') {
      const free = freeName(name, (taken) => draft.child(parent.id, taken) !== undefined);
      return { parent: parent.id, name: free };
    }
    if (conflict === 'fail') throw new FsError('exists', to, 'This name is taken.');
    if (there.protected === true || holdsProtected(draft, there)) throw refused(to);
    for (let at: DiskNode | undefined = node; at; at = above(draft, at)) {
      if (at.id === there.id)
        throw new FsError('invalid', to, 'A folder cannot be replaced by what is in it.');
    }
    draft.delete(there.id);
    return { parent: parent.id, name };
  }
}

const refused = (path: string): FsError =>
  new FsError('protected', path, 'This belongs to the system.');

const above = (draft: Draft, node: DiskNode): DiskNode | undefined =>
  node.parent === null ? undefined : draft.get(node.parent);

/** Nothing can be put into the root; a protected folder below it takes things as any other. */
function mayWriteIn(folder: DiskNode, path: string): void {
  if (folder.id === ROOT) throw refused(path);
}

const holdsProtected = (draft: Draft, node: DiskNode): boolean =>
  draft.children(node.id).some((child) => child.protected === true || holdsProtected(draft, child));

function find(draft: Draft, path: string): DiskNode | undefined {
  let at = draft.get(ROOT);
  for (const name of split(path)) at = at && draft.child(at.id, name);
  return at;
}

function nodeAt(draft: Draft, path: string): DiskNode {
  const node = find(draft, path);
  if (!node) throw new FsError('missing', path, 'Nothing is there.');
  return node;
}

function folderAt(draft: Draft, path: string): DiskNode {
  const node = nodeAt(draft, path);
  if (node.kind !== 'folder') throw new FsError('not-a-folder', path, 'This is a file.');
  return node;
}

function entryOf(draft: Draft, node: DiskNode, path = draft.path(node)): FsEntry {
  const { name, kind, created, modified, size, tags = [] } = node;
  return {
    path: path ?? node.origin ?? name,
    name: node.id === ROOT ? '/' : name,
    kind,
    created,
    modified,
    tags,
    protected: node.protected === true,
    ...(kind === 'file' ? { size } : {}),
  };
}

const trashedOf = (draft: Draft, node: DiskNode): FsTrashed => ({
  id: node.id,
  origin: node.origin ?? `/${node.name}`,
  deleted: node.deleted ?? node.modified,
  entry: entryOf(draft, node),
});

/** Every place that is another one now, as it was called before and is after. */
function pathsOf(before: Draft, after: Draft, changes: readonly NodeChange[]): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const change of changes) {
    const was = change.before && before.path(change.before);
    const is = change.after && after.path(change.after);
    for (const path of [was, is]) if (path) paths.add(path);
  }
  return paths;
}

/** The bytes that are still needed, those too that an undo would bring back. */
function bytesIn(nodes: readonly DiskNode[], history: readonly Undoable[]): ReadonlySet<string> {
  const ids = new Set<string>();
  const need = (node: DiskNode | undefined): void => {
    if (node?.bytes !== undefined) ids.add(node.bytes);
  };
  nodes.forEach(need);
  for (const { changes } of history) {
    for (const { before, after } of changes) {
      need(before);
      need(after);
    }
  }
  return ids;
}
