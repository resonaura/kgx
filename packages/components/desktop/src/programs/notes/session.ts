/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '../../locale/state.js';
import { createValue } from '../../core/value.js';
import { hitsIn, type Hit } from './editor/find.js';
import { dataText, textData, type NotesHost, type OpenedFile } from './host.js';
import * as change from './library/change.js';
import { NotesFolderSync } from './library/folder-sync.js';
import { unrefTimer } from './library/sync-helpers.js';
import { NotesSyncBridge } from './library/sync-bridge.js';
import { canLock, seal, unseal } from './library/lock.js';
import type { NotesStore } from './library/store.js';
import {
  ALL,
  FIRST_FOLDER,
  TRASH,
  type Library,
  type Note,
  type Preferences,
  type Rule,
} from './library/types.js';
import { groupsOf, notesIn, search, titleOf, type Group } from './library/view.js';
import { writeHtml } from './text/html.js';
import { readMarkdown, readPlain, writeMarkdown, writePlain } from './text/markdown.js';
import { insertObject } from './text/style.js';
import { newId, textBlock, type Block, type Draft } from './text/types.js';
import { Writer } from './text/writer.js';
import { phrase, type Said } from '../../locale/phrase.js';

export type Dialog =
  | { readonly kind: 'folder'; readonly move?: string }
  | { readonly kind: 'smart' }
  | { readonly kind: 'settings' }
  | { readonly kind: 'link' }
  | { readonly kind: 'rename'; readonly folder: string }
  | { readonly kind: 'remove-folder'; readonly folder: string }
  | { readonly kind: 'lock'; readonly note: string }
  | { readonly kind: 'delete'; readonly note: string }
  | { readonly kind: 'empty' }
  | { readonly kind: 'sync' };

export interface View {
  readonly place: string;
  readonly note: string | null;
  readonly query: string;
  /** All files of the place in the middle of the window. */
  readonly files: boolean;
  /** A note of the gallery is open. */
  readonly reading: boolean;
  readonly find: { readonly query: string; readonly at: number } | null;
  readonly dialog: Dialog | null;
  readonly notice: Said | null;
  readonly zoom: number;
  /** Rises when the text, or the search field, is to take the keyboard. */
  readonly writing: number;
  readonly searching: number;
  /** Rises when a note was locked or opened. */
  readonly locks: number;
}

export type Format = 'markdown' | 'html' | 'text';
const FORMATS = {
  markdown: ['md', 'text/markdown'],
  html: ['html', 'text/html'],
  text: ['txt', 'text/plain'],
} as const;

const MOST_FILE = 20_000_000;
const SEAL = 700;
const START: View = {
  place: ALL,
  note: null,
  query: '',
  files: false,
  reading: false,
  find: null,
  dialog: null,
  notice: null,
  zoom: 1,
  writing: 0,
  searching: 0,
  locks: 0,
};

interface Opened {
  readonly password: string;
  blocks: readonly Block[];
  timer?: ReturnType<typeof setTimeout>;
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** What the person does in the program: which notes are shown, and what happens to them. */
export class NotesSession {
  readonly view = createValue<View>(START);
  private open: { readonly id: string; readonly writer: Writer } | null = null;
  private readonly opened = new Map<string, Opened>();
  /** Locked notes whose text is being made unreadable; the program does not end before. */
  private readonly sealing = new Map<string, Promise<void>>();
  /** New notes that nothing was written in; they leave without a trace. */
  private readonly fresh = new Set<string>();
  readonly folderSync: NotesFolderSync | null;
  readonly sync: NotesSyncBridge;
  private readonly unfollow: () => void;

  constructor(
    readonly store: NotesStore,
    readonly host: NotesHost,
    readonly now: () => number = Date.now,
  ) {
    const [first] = this.listed();
    if (first) this.set({ note: first.id });
    if (host.disk) {
      const notesPlace = host.disk.places.find((p) => p.id === 'notes');
      const homePlace = host.disk.places.find((p) => p.id === 'home');
      const root =
        host.notesFolder ?? notesPlace?.path ?? `${homePlace?.path ?? '/home/yuzu'}/Notes`;
      this.folderSync = new NotesFolderSync({ store, disk: host.disk, root, now });
      // Defer disk markdown scan so Notes opens instantaneously from SQLite without blocking first paint.
      unrefTimer(
        setTimeout(() => {
          void this.folderSync?.start();
        }, 800),
      );
    } else {
      this.folderSync = null;
    }
    this.sync = new NotesSyncBridge(
      store, host.disk, this.folderSync, now, undefined, host.apple, host.syncState,
      (ids) => {
        if (this.open && ids.includes(this.open.id)) {
          this.open = null;
          this.set({ locks: this.view.state().locks + 1 });
        }
      },
    );
    this.unfollow = this.sync.follow();
  }

  set(next: Partial<View>): void {
    this.view.set((view) => ({ ...view, ...next }));
  }

  private get library(): Library { return this.store.state(); }
  note(id: string | null = this.view.state().note): Note | undefined {
    return this.library.notes.find((note) => note.id === id);
  }
  blocksOf(note: Note): readonly Block[] | null {
    return note.sealed ? (this.opened.get(note.id)?.blocks ?? null) : note.blocks;
  }
  isOpen(note: Note): boolean { return note.sealed !== undefined && this.opened.has(note.id); }

  groups(system?: TimeLocale): readonly Group[] {
    const { place, query } = this.view.state();
    const all = notesIn(this.library, place, this.now());
    return groupsOf(search(all, query, this.library), this.library, this.now(), system);
  }

  listed(): readonly Note[] {
    return this.groups().flatMap(({ notes }) => notes);
  }

  /** The text that is being written; one for each note that comes into the window. */
  writer(): Writer | null {
    const note = this.note();
    const blocks = note && this.blocksOf(note);
    if (!note || !blocks) return null;
    if (this.open?.id !== note.id) {
      const { id } = note;
      this.open = { id, writer: new Writer(blocks, (next) => this.written(id, next), this.now) };
    }
    return this.open.writer;
  }

  private written(id: string, blocks: readonly Block[]): void {
    this.fresh.delete(id);
    const opened = this.opened.get(id);
    if (!opened) {
      this.store.set((library) => change.write(library, id, blocks, this.now()));
      return;
    }
    opened.blocks = blocks;
    clearTimeout(opened.timer);
    opened.timer = setTimeout(() => void this.sealAgain(id), SEAL);
  }

  private sealAgain(id: string): Promise<void> {
    const opened = this.opened.get(id);
    const before = this.sealing.get(id) ?? Promise.resolve();
    if (opened?.timer === undefined) return before;
    clearTimeout(opened.timer);
    delete opened.timer;
    const { blocks, password } = opened;
    // One after the other, so that the last text is the one that stays.
    const work = before.then(() => this.sealed(id, blocks, password));
    this.sealing.set(id, work);
    return work;
  }

  private async sealed(id: string, blocks: readonly Block[], password: string): Promise<void> {
    try {
      const secret = await seal(blocks, password);
      const title = titleOf({ blocks });
      this.store.set((library) =>
        change.changeNote(library, id, (note) => ({
          ...note,
          sealed: secret,
          blocks: [textBlock('title', title)],
          edited: this.now(),
        })),
      );
    } catch (error) {
      this.set({ notice: phrase('The note is not locked: {reason}', { reason: reasonOf(error) }) });
    }
  }

  /** Leaves the note that is open; an empty new one goes away. */
  private leave(next: string | null): void {
    const { note } = this.view.state();
    if (note === null || note === next) return;
    if (this.fresh.delete(note)) {
      this.store.set((library) => ({
        ...library,
        notes: library.notes.filter(({ id }) => id !== note),
      }));
    }
    void this.sealAgain(note);
    if (this.open?.id === note) this.open = null;
  }

  select(id: string | null, more: Partial<View> = {}): void {
    this.leave(id);
    this.set({ note: id, find: null, ...more });
  }

  go(place: string): void {
    this.leave(null);
    this.set({ place, query: '', files: false, reading: false, find: null });
    this.set({ note: this.listed()[0]?.id ?? null });
  }

  /** Another note comes in sight where the one that was open left the list. */
  private follow(apply: (library: Library) => Library, id: string): void {
    const before = this.listed();
    const at = before.findIndex((note) => note.id === id);
    this.store.set(apply);
    const after = this.listed();
    if (this.view.state().note !== id || after.some((note) => note.id === id)) return;
    this.select((after[at] ?? after.at(-1))?.id ?? null, { reading: false });
  }

  prefer(next: Partial<Preferences>): void {
    this.store.set((library) => ({
      ...library,
      preferences: { ...library.preferences, ...next },
    }));
  }

  // Notes

  create(blocks?: readonly Block[]): void {
    const { place } = this.view.state();
    const target =
      (place === ALL || place === FIRST_FOLDER ? this.sync.defaultICloudFolderId() : null) ?? place;
    const [library, id] = change.addNote(this.library, target, this.now(), blocks);
    this.leave(id);
    this.store.set(() => library);
    if (!blocks) this.fresh.add(id);
    const stays = notesIn(library, place, this.now()).some((note) => note.id === id);
    this.select(id, {
      place: stays ? place : target,
      query: '',
      files: false,
      reading: true,
      writing: this.view.state().writing + 1,
    });
  }

  duplicate(id: string): void {
    const [library, copy] = change.duplicate(this.library, id, this.now());
    if (copy === id) return;
    this.store.set(() => library);
    this.select(copy);
  }

  /** Deletes a note. One among the deleted ones is asked about first, for it goes for good. */
  remove(id: string, sure = false): void {
    const note = this.note(id);
    if (!note) return;
    if (note.deleted !== undefined && !sure) {
      this.set({ dialog: { kind: 'delete', note: id } });
      return;
    }
    this.follow((library) => change.remove(library, id, this.now()), id);
  }

  restore(id: string): void { this.follow((library) => change.restore(library, id), id); }
  move(id: string, folder: string): void { this.follow((library) => change.move(library, id, folder), id); }
  pin(id: string): void { this.store.set((library) => change.pin(library, id)); }
  emptyTrash(): void {
    this.store.set(change.emptyTrash);
    if (this.view.state().place === TRASH) this.select(null);
  }

  // Folders

  addFolder(name: string, rule?: Rule, move?: string): void {
    const [library, id] = change.addFolder(this.library, name, rule);
    this.store.set(() => library);
    if (move === undefined) this.go(id);
    else this.move(move, id);
  }

  renameFolder(id: string, name: string): void {
    this.store.set((library) => change.renameFolder(library, id, name));
  }

  removeFolder(id: string): void {
    this.store.set((library) => change.removeFolder(library, id, this.now()));
    if (this.view.state().place === id) this.go(ALL);
  }

  // Locks

  readonly canLock = canLock;

  async lock(id: string, password: string): Promise<void> {
    const note = this.note(id);
    if (!note || note.sealed || password === '') return;
    await this.sealed(id, note.blocks, password);
    this.close(id);
  }

  /** Hides the text of a locked note again. */
  close(id: string): void {
    void this.sealAgain(id);
    this.opened.delete(id);
    if (this.open?.id === id) this.open = null;
    this.set({ locks: this.view.state().locks + 1 });
  }

  /** Opens a locked note; `false` where the password is another one. */
  async unlock(id: string, password: string): Promise<boolean> {
    const note = this.note(id);
    if (!note?.sealed) return true;
    const blocks = await unseal(note, password);
    if (!blocks) return false;
    this.opened.set(id, { password, blocks });
    this.set({ locks: this.view.state().locks + 1 });
    return true;
  }

  removeLock(id: string): void {
    const opened = this.opened.get(id);
    if (!opened) return;
    clearTimeout(opened.timer);
    this.opened.delete(id);
    if (this.open?.id === id) this.open = null;
    this.store.set((library) =>
      change.changeNote(library, id, ({ sealed: _sealed, ...note }) => ({
        ...note,
        blocks: opened.blocks,
      })),
    );
    this.set({ locks: this.view.state().locks + 1 });
  }

  // Text

  act(edit: (draft: Draft) => Draft): void {
    if (this.note()?.deleted !== undefined) return;
    this.writer()?.act(edit);
    this.set({ writing: this.view.state().writing + 1 });
  }

  hits(): readonly Hit[] {
    const { find } = this.view.state();
    const note = this.note();
    const blocks = note && this.blocksOf(note);
    return find && blocks ? hitsIn(blocks, find.query) : [];
  }

  findNext(by: -1 | 1): void {
    const { find } = this.view.state();
    const count = this.hits().length;
    if (find && count > 0) this.set({ find: { ...find, at: (find.at + by + count) % count } });
  }

  // Files

  private readonly nameOf = (file: string): string => this.library.files[file]?.name ?? 'File';

  private async tell(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.set({ notice: reasonOf(error) });
    }
  }

  attach(files: readonly OpenedFile[]): void {
    const large = files.filter(({ size }) => size > MOST_FILE);
    if (large.length > 0) {
      this.set({
        notice: phrase('{names}: larger than 20 MB.', {
          names: large.map(({ name }) => name).join(', '),
        }),
      });
    }
    for (const file of files) {
      if (file.size > MOST_FILE) continue;
      const id = newId();
      this.store.set((library) => change.addFile(library, { ...file, id }));
      this.act((draft) =>
        insertObject(draft, { id: newId(), type: 'file', file: id, small: false }),
      );
    }
  }

  chooseFiles(): Promise<void> {
    return this.tell(async () => this.attach(await this.host.open('any')));
  }

  saveFile(id: string): Promise<void> {
    return this.tell(async () => {
      const file = this.library.files[id];
      if (file) await this.host.save(file.name, file.data);
    });
  }

  /** Each text file becomes a note; Markdown keeps its styles. */
  importTexts(): Promise<void> {
    return this.tell(async () => this.takeTexts(await this.host.open('text')));
  }

  takeTexts(files: readonly Pick<OpenedFile, 'name' | 'data'>[]): void {
    for (const { name, data } of files) {
      const read = /\.(md|markdown)$/i.test(name) ? readMarkdown : readPlain;
      this.create(read(dataText(data)));
    }
  }

  textAs(format: Format): string | null {
    const note = this.note();
    const blocks = note && this.blocksOf(note);
    if (!note || !blocks) return null;
    if (format === 'markdown') return writeMarkdown(blocks, this.nameOf);
    if (format === 'text') return writePlain(blocks, this.nameOf);
    return writeHtml(titleOf(note), blocks, this.nameOf, (id) => this.library.files[id]?.data);
  }

  export(format: Format): Promise<void> {
    return this.tell(async () => {
      const text = this.textAs(format);
      const note = this.note();
      if (text === null || !note) return;
      const [ending, mime] = FORMATS[format];
      const name = titleOf(note)
        .replaceAll(/[/\\:*?"<>|\p{Cc}]/gu, ' ')
        .trim()
        .slice(0, 80);
      await this.host.save(`${name || 'Note'}.${ending}`, textData(mime, text));
    });
  }

  print(): void {
    const html = this.textAs('html');
    const note = this.note();
    if (html !== null && note) this.host.print?.(html, titleOf(note));
  }

  copyText(): void {
    const text = this.textAs('text');
    if (text !== null) this.host.copy(text);
  }

  canOpenInEditor(): boolean {
    return this.folderSync !== null && this.host.openInEditor !== undefined;
  }

  async openInEditor(noteId: string | null = this.view.state().note): Promise<void> {
    if (!noteId || !this.folderSync || !this.host.openInEditor) return;
    const path = await this.folderSync.pathForNote(noteId);
    if (path) this.host.openInEditor(path);
  }

  /** Saves what waits, before the program ends. */
  async end(): Promise<void> {
    this.leave(null);
    await this.sync.flushPendingPushes();
    this.unfollow();
    await this.folderSync?.syncToDisk();
    this.folderSync?.dispose();
    await Promise.all(
      [...this.opened.keys()].map((id) => this.sealAgain(id)).concat([...this.sealing.values()]),
    );
    await this.store.flush();
  }
}
