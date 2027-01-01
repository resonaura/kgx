/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import { phrase, type Phrase } from '../../locale/phrase.js';
import type { MediaBridge, MediaEntry } from '../media/types.js';
import { deduplicatePhotos, type PhotoRecord, type UnifiedPhoto } from '../sync/index.js';
import { DEFAULT_PHOTO_EDIT, isPhotoEdited } from '../viewer/presets.js';
import type { PhotoEditState } from '../viewer/types.js';
import { PhotoAccounts, type AccountsState } from './accounts.js';
import { FIRST_STATE, type PhotosSessionOptions, type PhotosViewState } from './state.js';
import { noted, readBook, writeBook, type LibraryBook } from './library/book.js';
import { folderOf, localEntries, localId, readFacts, recordOf, stampOf } from './library/local.js';
import { twinsOf } from './library/look.js';
import { memoriesFor, photoById } from './library/lookup.js';
import { PhotoDesk } from './desk.js';
import { found, idsOf, libraryOf, photosIn } from './library/photos.js';
import type { Album, Collection, LibraryPhoto, NotePatch } from './library/types.js';

export type { ICloudConnectionState, ImmichConnectionState } from './accounts.js';
export type { PhotosSessionOptions, PhotosViewState } from './state.js';

/** So long a deleted photo can be taken back. */
export const KEPT_FOR = 30 * 86_400_000;
const SAVE_AFTER = 500;
/** How large a photo among the others can be. */
export const TILES = { min: 64, max: 340 };

/**
 * The library of Photos: files of this computer, of Immich and of iCloud, where one photo that is in
 * several places is one. What is done to a photo is written beside it, and never into its file.
 */
export class PhotosSession extends PhotoAccounts<PhotosViewState> {
  readonly state = createValue<PhotosViewState>(FIRST_STATE);
  readonly media: MediaBridge | undefined;
  readonly verify: PhotosSessionOptions['verify'];
  readonly desk = new PhotoDesk((id) => {
    const photo = this.photo(id);
    return photo ? this.bytesOf(photo) : Promise.reject(new Error('This photo is not here.'));
  });
  get previousCount() {
    return this.book.visibleCount;
  }
  private readonly store: StorePort | undefined;
  private readonly onOpenInViewer: ((path: string) => void) | undefined;
  private book: LibraryBook;
  private entries: readonly MediaEntry[] = [];
  private unified: readonly UnifiedPhoto[] = [];
  private loading: Promise<void> | null = null;
  private reader = 0;
  private readonly unfollow: () => void;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: PhotosSessionOptions = {}) {
    super(options.fetchFn, options.apple, options.cache);
    this.media = options.media;
    this.desk.useMovies(this.media, (id) => this.photo(id)?.localPath);
    this.store = options.store;
    this.verify = options.verify;
    this.onOpenInViewer = options.onOpenInViewer;
    this.book = readBook(options.store?.load() ?? null);
    this.set({ albums: this.book.albums });
    void this.startHydration();
    this.unfollow = this.followApple();
  }

  end(): void {
    this.reader += 1;
    this.stopWarmup();
    this.desk.release();
    this.unfollow();
    this.keep();
  }

  set(patch: Partial<PhotosViewState>): void {
    if (patch.openId === null && this.state.state().openId !== null) this.desk.release();
    this.state.set((prev) => ({ ...prev, ...patch }));
  }

  protected setAccounts(patch: Partial<AccountsState>): void {
    this.set(patch);
  }

  notify(notice: Phrase): void {
    clearTimeout(this.noticeTimer);
    this.set({ notice });
    this.noticeTimer = setTimeout(() => this.set({ notice: null }), 2600);
  }

  /** Looks through the folders once, when the program opens. */
  ensureLocalLoaded(): Promise<void> {
    if (this.state.state().loaded) return Promise.resolve();
    this.loading ??= this.loadLocal().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  async loadLocal(): Promise<void> {
    const { media } = this;
    if (media) {
      this.entries = await localEntries(media);
      this.follow();
      this.greet();
    }
    this.set({ loaded: true });
    this.recompute();
    this.purge();
    void this.readAll();
  }

  private follow(): void {
    const here = new Set(this.entries.map(({ id }) => localId(id)));
    const lost = [...this.book.facts].filter(([id]) => id.startsWith('local:') && !here.has(id));
    if (lost.length === 0) return;
    const notes = new Map(this.book.notes);
    const facts = new Map(this.book.facts);
    const names = new Map<string, string>();
    for (const [id, known] of lost) {
      const moved = this.entries.find(
        (entry) => !facts.has(localId(entry.id)) && stampOf(entry) === known.stamp,
      );
      if (!moved) continue;
      const to = localId(moved.id);
      const note = notes.get(id);
      names.set(id, to);
      facts.set(to, known);
      facts.delete(id);
      if (note) notes.set(to, note);
      notes.delete(id);
    }
    const albums = this.book.albums.map((album) => ({
      ...album,
      photos: album.photos.map((id) => names.get(id) ?? id),
    }));
    this.write({ notes, facts, albums });
  }

  private greet(): void {
    const first = this.book.notes.size === 0;
    const notes = new Map(this.book.notes);
    const now = Date.now();
    for (const entry of this.entries) {
      const id = localId(entry.id);
      const note = notes.get(id);
      if (note?.addedAt === undefined)
        notes.set(id, { ...note, addedAt: first ? (entry.modified ?? now) : now });
    }
    this.write({ ...this.book, notes });
  }

  /** Reads what is not known yet, one file at a time, while the library can be used already. */
  private async readAll(): Promise<void> {
    const { media } = this;
    const turn = ++this.reader;
    if (!media) return;
    const left = this.entries.filter(
      (entry) => this.book.facts.get(localId(entry.id))?.stamp !== stampOf(entry),
    );
    if (left.length > 0) this.set({ reading: { done: 0, all: left.length } });
    let since = Date.now();
    for (const [done, entry] of left.entries()) {
      const known = await readFacts(entry, media).catch(() => ({ stamp: stampOf(entry) }));
      if (turn !== this.reader) return;
      const facts = new Map(this.book.facts).set(localId(entry.id), known);
      this.write({ ...this.book, facts });
      // The whole library is put together again for many at once, and not for each.
      if (Date.now() - since < 700 && done + 1 < left.length) continue;
      this.set({ reading: { done: done + 1, all: left.length } });
      this.recompute();
      since = Date.now();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    this.set({ reading: null });
  }

  protected recompute(): void {
    const { media } = this;
    const local = media
      ? this.entries.map((entry): PhotoRecord => {
          const facts = this.book.facts.get(localId(entry.id));
          return recordOf(entry, facts, folderOf(entry, media));
        })
      : [];
    const { photos, stats } = deduplicatePhotos([
      ...local,
      ...this.immichRecords,
      ...this.icloudRecords,
    ]);
    this.unified = photos;
    this.set({ stats });
    this.refresh();
  }

  private refresh(): void {
    const photos = libraryOf(this.unified, this.book);
    const seen = photosIn(photos, 'library', []);
    this.count = seen.length;
    this.set({
      photos,
      albums: this.book.albums,
      folders: [...new Set(seen.flatMap((photo) => photo.albums))].toSorted((a, b) =>
        a.localeCompare(b),
      ),
      twins: twinsOf(seen),
    });
  }

  private count = 0;
  private write(book: LibraryBook): void {
    this.book = book;
    clearTimeout(this.saveTimer);
    if (this.store) this.saveTimer = setTimeout(() => this.keep(), SAVE_AFTER);
  }

  /** Writes down at once what waits to be. */
  keep(): void {
    clearTimeout(this.saveTimer);
    const { loaded, hydrating } = this.state.state();
    if (loaded && !hydrating) this.book = { ...this.book, visibleCount: this.count };
    this.store?.save(writeBook(this.book));
  }

  photo(id: string | null): LibraryPhoto | null {
    if (id === null) return null;
    const { photos } = this.state.state();
    return photoById(photos, id);
  }

  /** Writes something down for some photos, for all the copies of each. */
  note(ids: Iterable<string>, change: (photo: LibraryPhoto) => NotePatch): void {
    const notes = new Map(this.book.notes);
    for (const id of ids) {
      const photo = this.photo(id);
      if (!photo) continue;
      const patch = change(photo);
      for (const copy of idsOf(photo)) {
        notes.set(copy, noted(notes.get(copy), patch));
      }
    }
    this.write({ ...this.book, notes });
    this.refresh();
  }

  setAlbums(change: (albums: readonly Album[]) => readonly Album[]): void {
    this.write({ ...this.book, albums: change(this.book.albums) });
    this.refresh();
  }

  private targetsOf(ids: Iterable<string>): readonly LibraryPhoto[] {
    return [...ids].map((id) => this.photo(id)).filter((p): p is LibraryPhoto => p !== null);
  }

  toggleFavorite(...ids: readonly string[]): void {
    const next = !ids.every((id) => this.photo(id)?.favorite === true);
    const targets = this.targetsOf(ids);
    this.note(ids, () => ({ favorite: next }));
    if (targets.length > 0) void this.syncProviderFlag(targets, 'favorite', next);
  }

  hide(ids: Iterable<string>, hidden: boolean): void {
    const idList = [...ids];
    const targets = this.targetsOf(idList);
    this.note(idList, () => ({ hidden }));
    this.leave(idList);
    if (targets.length > 0) void this.syncProviderHidden(targets, hidden);
  }

  /** Re-locks the Hidden album and purges any decrypted hidden thumbnails from RAM. */
  lockHidden(): void {
    this.clearHiddenMemory();
    const { openId, collection, unlocked } = this.state.state();
    const openPhoto = this.photo(openId);
    if (!unlocked && !openPhoto?.hidden) return;
    this.set({
      unlocked: false,
      ...(collection === 'hidden' || openPhoto?.hidden
        ? { openId: null, editing: false, chosen: new Set() }
        : {}),
    });
  }

  remove(ids: Iterable<string>): void {
    const idList = [...ids];
    const targets = this.targetsOf(idList);
    this.note(idList, () => ({ deletedAt: Date.now() }));
    this.leave(idList);
    if (targets.length > 0) void this.syncProviderFlag(targets, 'deleted', true);
  }

  restore(ids: Iterable<string>): void {
    const idList = [...ids];
    const targets = this.targetsOf(idList);
    this.note(idList, () => ({ deletedAt: undefined }));
    this.leave(idList);
    if (targets.length > 0) void this.syncProviderFlag(targets, 'deleted', false);
  }

  /** They are not where they were: nothing of them stays chosen or open. */
  private leave(ids: Iterable<string>): void {
    const { chosen, openId } = this.state.state();
    const gone = new Set(ids);
    if (openId !== null && gone.has(openId)) this.step(1, gone);
    this.set({ chosen: new Set([...chosen].filter((id) => !gone.has(id))) });
  }

  /** Files of this computer go to the Trash. A server keeps its own, and they are not shown again. */
  async erase(ids: Iterable<string>): Promise<void> {
    const paths = [...ids].flatMap((id) => {
      const photo = this.photo(id);
      return photo ? photo.refs.flatMap(({ localPath }) => localPath ?? []) : [];
    });
    this.leave(ids);
    this.note(ids, () => ({ gone: true, edit: undefined }));
    for (const path of paths) await this.media?.remove?.(path).catch(() => undefined);
  }

  private purge(): void {
    const before = Date.now() - KEPT_FOR;
    const old = this.state.state().photos.filter(({ deletedAt }) => (deletedAt ?? before) < before);
    if (old.length > 0) void this.erase(old.map(({ id }) => id));
  }

  /** Keeps the best of the photos that look the same, with what was said of all of them. */
  merge(group: readonly LibraryPhoto[]): void {
    const size = ({ width = 0, height = 0 }: LibraryPhoto): number => width * height;
    const [best, ...rest] = group.toSorted(
      (a, b) => size(b) - size(a) || (b.fileSize ?? 0) - (a.fileSize ?? 0),
    );
    if (!best) return;
    this.note([best.id], () => ({
      favorite: group.some(({ favorite }) => favorite),
      keywords: [...new Set(group.flatMap(({ keywords }) => keywords))],
      people: [...new Set(group.flatMap(({ people }) => people))],
      ...(best.caption === ''
        ? { caption: rest.find(({ caption }) => caption !== '')?.caption ?? '' }
        : {}),
    }));
    const others = new Set(rest.flatMap(idsOf));
    this.setAlbums((albums) =>
      albums.map((album) => ({
        ...album,
        photos: [...new Set(album.photos.map((id) => (others.has(id) ? best.id : id)))],
      })),
    );
    this.remove(rest.map(({ id }) => id));
  }

  setEdit(ids: Iterable<string>, edit: PhotoEditState | null): void {
    this.note(ids, () => ({ edit: edit && isPhotoEdited(edit) ? edit : undefined }));
  }

  /** The colours of one photo go to others. Each keeps its own frame, marks and size. */
  pasteEdit(photos: readonly LibraryPhoto[]): void {
    const { copied } = this.state.state();
    if (!copied) return;
    this.note(
      photos.map(({ id }) => id),
      ({ edit }) => {
        const { transform, markup, erased, size, retouch } = edit ?? DEFAULT_PHOTO_EDIT;
        const next = { ...copied, transform, markup, erased, size, retouch };
        return { edit: isPhotoEdited(next) ? next : undefined };
      },
    );
  }

  takeOut(album: string, ids: readonly string[]): void {
    const gone = new Set(ids.flatMap((id) => idsOf(this.photo(id) ?? { id, refs: [] })));
    this.setAlbums((albums) =>
      albums.map((one) =>
        one.id === album ? { ...one, photos: one.photos.filter((id) => !gone.has(id)) } : one,
      ),
    );
    this.leave(ids);
  }

  async refreshAll(): Promise<void> {
    await Promise.all([this.loadLocal(), this.syncAccounts()]);
  }

  /** Puts files of the computer, or from a dialog, into the library. */
  async importFiles(): Promise<void> {
    const { media } = this;
    const folder = media?.folders?.().find(({ label }) => /pictures/i.test(label))?.id;
    const files = await media?.importLocal?.();
    if (!media?.write || folder === undefined || !files || files.length === 0) return;
    const taken = new Set(this.entries.map(({ id }) => id));
    for (const { name, bytes } of files) {
      const dot = name.lastIndexOf('.');
      const [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
      let path = `${folder}/${name}`;
      for (let number = 2; taken.has(path); number += 1) path = `${folder}/${stem} ${number}${end}`;
      taken.add(path);
      await media.write(path, bytes);
    }
    await this.loadLocal();
    this.set({ collection: 'imports', openId: null });
    this.notify(phrase('Photos imported: {count}', { count: files.length }));
  }

  /** The photos of the place that is open, with what is searched for. */
  shown(): readonly LibraryPhoto[] {
    const { photos, collection, albums, query, unlocked } = this.state.state();
    if (collection === 'hidden' && !unlocked) return [];
    if (collection.startsWith('memory:')) {
      const memory = this.memories().find(({ id }) => id === collection.slice(7));
      return found(memory?.photos ?? [], query);
    }
    return found(photosIn(photos, collection, albums), query);
  }

  go(collection: Collection): void {
    this.set({ collection, chosen: new Set(), openId: null, editing: false, unlocked: false });
  }

  open(id: string | null): void {
    this.set({ openId: id, editing: false, ...(id === null ? {} : { chosen: new Set([id]) }) });
    this.lay();
  }

  /** Shows the photo beside the one that is open, past those that are `without`. */
  step(by: -1 | 1, without: ReadonlySet<string> = new Set()): void {
    const { openId } = this.state.state();
    const shown = this.shown();
    const at = shown.findIndex(({ id }) => id === openId);
    const next = (from: number, way: number): LibraryPhoto | undefined => {
      for (let place = from; place >= 0 && place < shown.length; place += way) {
        const photo = shown[place];
        if (photo && !without.has(photo.id)) return photo;
      }
      return undefined;
    };
    const photo = next(at + by, by) ?? (without.size > 0 ? next(at - by, -by) : undefined);
    if (photo) this.open(photo.id);
    else if (without.size > 0) this.open(null);
  }

  bytesOf(photo: LibraryPhoto): Promise<Uint8Array> {
    const { localPath } = photo;
    return localPath !== undefined && this.media
      ? this.media.read(localPath)
      : this.remoteBytes(photo, photo.hidden);
  }

  private lay(): void {
    const photo = this.photo(this.state.state().openId);
    if (!photo) return;
    const { id, filename: name, mediaType: kind, fileSize, takenAt: modified } = photo;
    void this.desk.lay(
      { id, name, kind, modified, ...(fileSize === undefined ? {} : { size: fileSize }) },
      photo.edit,
    );
  }

  /** Opens the dark room for the open photo. Tells whether there is one for it. */
  startEditing(): boolean {
    const { openId, editing, collection } = this.state.state();
    if (this.photo(openId)?.mediaType !== 'image' || editing || collection === 'deleted')
      return false;
    this.desk.set({ zoom: 0, comparing: false, original: false });
    this.set({ editing: true });
    return true;
  }

  look(scale: PhotosViewState['scale']): void {
    this.go('library');
    this.set({ scale });
  }

  zoomTiles(by: -1 | 1): void {
    const { tile } = this.state.state();
    this.set({ tile: Math.max(TILES.min, Math.min(TILES.max, Math.round(tile * 1.25 ** by))) });
  }

  finish(keep: boolean): void {
    const { openId } = this.state.state();
    if (keep) this.desk.keepCrop();
    if (keep && openId !== null) this.setEdit([openId], this.desk.state().photoEdit);
    this.set({ editing: false });
    this.lay();
  }

  memories = () => memoriesFor(this.state.state().photos);

  canOpenInViewer = (photo: LibraryPhoto | UnifiedPhoto): boolean =>
    photo.localPath !== undefined &&
    this.onOpenInViewer !== undefined &&
    !('hidden' in photo && photo.hidden === true);

  openInViewer(photo: LibraryPhoto | UnifiedPhoto): void {
    if (this.canOpenInViewer(photo) && photo.localPath) this.onOpenInViewer?.(photo.localPath);
  }
}
