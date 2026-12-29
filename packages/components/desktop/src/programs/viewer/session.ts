/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { invalidateThumbnails } from '../media/thumb-cache.js';
import {
  mediaKindOf,
  mimeOf,
  type ImportedFile,
  type MediaBridge,
  type MediaEntry,
} from '../media/types.js';
import { outputOf, printable, type Output } from './output.js';
import {
  exported,
  pictureToExport,
  type ExportChoice,
  type ExportFormat,
  type ExportPicture,
} from './export.js';
import type { FilterBook } from '../filters/filter.js';
import type { StorePort } from '../../core/ports.js';
import { readSignatures, writeSignatures } from './markup/keep.js';
import { decodeImageBytes } from './decode.js';
import type { DecodedBitmap } from './image-ops.js';
import { pagesFrom } from './pdf/insert.js';
import { PdfLockedError } from './pdf/paper.js';
import { DEFAULT_PHOTO_EDIT } from './presets.js';
import { decodeMediaIntoPatch, ZOOMS, type ViewerState } from './session-state.js';
import { ViewerTabs } from './tabs.js';
import type { InspectorTab } from './types.js';
import { phrase } from '../../locale/phrase.js';

export {
  nextMarkupId,
  type PdfSearchMatch,
  type TextPromptState,
  type ViewerState,
} from './session-state.js';

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Opens, shows and saves the documents of Viewer. */
export class ViewerSession extends ViewerTabs {
  private readonly importedBytes = new Map<string, Uint8Array>();
  private opening: Promise<void> = Promise.resolve();
  /** The picture that nobody asked for. */
  private offered: string | null = null;
  /** What was asked for while there were changes that are not saved. */
  private waiting: (() => void | Promise<void>) | null = null;

  constructor(
    private bridge: MediaBridge,
    /** Where the signatures stay. */
    private readonly store?: StorePort,
    readonly filters?: FilterBook,
  ) {
    super();
    const signatures = readSignatures(store?.load() ?? null);
    if (signatures) this.set({ signatures, activeSignatureId: signatures[0]?.id ?? '' });
  }

  protected override keepSignatures(): void {
    this.store?.save(writeSignatures(this.state().signatures));
  }

  setBridge(bridge: MediaBridge): void {
    this.bridge = bridge;
  }

  get currentBridge(): MediaBridge {
    return this.bridge;
  }

  /** Shows the first picture there is, unless something else is open. */
  ensureOpened(): Promise<void> {
    return this.inTurn(async () => {
      if (this.state().activeId !== null || this.state().loading) return;
      const folders = this.bridge.folders?.() ?? [];
      for (const folder of [...folders.map(({ id }) => id), undefined]) {
        const items = (await this.bridge.list?.(folder)) ?? [];
        const [first] = items;
        if (!first) continue;
        this.offered = first.id;
        return this.openEntry(first, items, folder);
      }
    });
  }

  async openFolder(folderId: string): Promise<void> {
    const items = (await this.bridge.list?.(folderId)) ?? [];
    const [first] = items;
    if (first) await this.openEntry(first, items, folderId);
    else this.set({ folder: folderId, siblings: [] });
  }

  async openById(id: string, siblings?: readonly MediaEntry[]): Promise<void> {
    const found = siblings?.find((item) => item.id === id);
    const name = found?.name ?? id.slice(id.lastIndexOf('/') + 1) ?? 'Document';
    const entry: MediaEntry = found ?? { id, name, kind: mediaKindOf(name) };
    const folder = entry.folder ?? (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '');
    const list =
      siblings && siblings.length > 0
        ? siblings
        : ((await this.bridge.list?.(folder || undefined)) ?? [entry]);
    await this.openEntry(entry, list, folder);
  }

  /**
   * Opens files that were asked for from elsewhere, each where it is open already or in a tab of its
   * own. The picture that Viewer showed by itself makes room for the first of them.
   */
  openFiles(ids: readonly string[]): Promise<void> {
    return this.inTurn(async () => {
      for (const id of ids) {
        const { activeId, dirty } = this.state();
        if (activeId === id || (await this.found(id))) continue;
        if (activeId !== null && (dirty || activeId !== this.offered)) await this.newTab();
        await this.openById(id);
      }
    });
  }

  private inTurn(work: () => Promise<void>): Promise<void> {
    const done = this.opening.then(work);
    this.opening = done.catch(() => undefined);
    return done;
  }

  /** Goes on at once, or asks first what becomes of the changes. */
  async whenKept(go: () => void | Promise<void>): Promise<void> {
    if (!this.state().dirty) return go();
    this.waiting = go;
    this.set({ leaving: true });
  }

  async leave(answer: 'save' | 'drop' | 'stay'): Promise<void> {
    const go = this.waiting;
    this.waiting = null;
    this.set({ leaving: false });
    if (answer === 'stay' || !go) return;
    if (answer === 'save' && !(await this.save())) return;
    this.set({ dirty: false });
    await go();
  }

  async openEntry(
    entry: MediaEntry,
    siblings: readonly MediaEntry[] = this.state().siblings,
    folder = entry.folder ?? this.state().folder,
  ): Promise<void> {
    if (await this.found(entry.id)) return;
    await this.whenKept(() => this.load(entry, siblings, folder));
  }

  protected async load(
    entry: MediaEntry,
    siblings: readonly MediaEntry[],
    folder: string,
  ): Promise<void> {
    const token = ++this.loadToken;
    this.resetHistory();
    this.set({
      activeId: entry.id,
      name: entry.name,
      kind: entry.kind,
      size: entry.size ?? 0,
      modified: entry.modified,
      folder,
      siblings: siblings.length > 0 ? siblings : [entry],
      loading: true,
      error: null,
      dirty: false,
      comparing: false,
      cropping: false,
      contactSheet: false,
      selectedMarkupId: null,
      pick: null,
      textPrompt: null,
      pdfSearchOpen: false,
      pdfSearchQuery: '',
      pdfMatches: [],
      letters: null,
      words: null,
      marking: false,
      bitmap: null,
      pdf: null,
      locked: null,
      password: null,
      exportSheet: null,
      zoom: 0,
    });
    try {
      const bytes = this.importedBytes.get(entry.id) ?? (await this.bridge.read(entry.id));
      if (token !== this.loadToken) return;
      this.original = bytes;
      await this.read(entry, bytes, token);
    } catch (error) {
      if (token !== this.loadToken) return;
      this.set({ loading: false, error: words(error) });
    }
  }

  private async read(
    entry: MediaEntry,
    bytes: Uint8Array,
    token: number,
    password?: string,
  ): Promise<void> {
    try {
      const patch = await decodeMediaIntoPatch(entry, bytes, this.state().inspectorTab, password);
      if (token === this.loadToken) this.set({ ...patch, locked: null, ...this.first(entry) });
    } catch (error) {
      if (!(error instanceof PdfLockedError)) throw error;
      if (token === this.loadToken)
        this.set({ loading: false, locked: { wrong: password !== undefined } });
    }
  }

  /** What a document has from the moment that it is seen. */
  protected first(_entry: MediaEntry): Partial<ViewerState> {
    return {};
  }

  /** One of the pictures of the file that is open, not larger than `longest`. */
  async pictureOf(part: number, longest: number): Promise<DecodedBitmap | null> {
    const { original } = this;
    return original ? decodeImageBytes(original, this.state().name, longest, part) : null;
  }

  /** Shows another picture of the same file. */
  async showPicture(part: number): Promise<void> {
    const { original, loadToken } = this;
    const { name, bitmap } = this.state();
    if (!original || !bitmap || (bitmap.part ?? 0) === part) return;
    await this.whenKept(async () => {
      const next = await decodeImageBytes(original, name, undefined, part);
      if (loadToken !== this.loadToken) return;
      this.resetHistory();
      this.set({ bitmap: next, photoEdit: DEFAULT_PHOTO_EDIT, pick: null, selectedMarkupId: null });
    });
  }

  /** Tries a password on the document that asks for one. */
  async unlock(password: string): Promise<void> {
    const { activeId, name, kind } = this.state();
    if (!activeId || !this.original) return;
    try {
      await this.read({ id: activeId, name, kind }, this.original, this.loadToken, password);
    } catch (error) {
      this.set({ locked: null, error: words(error) });
    }
  }

  async importLocalFiles(): Promise<void> {
    await this.openImported((await this.bridge.importLocal?.()) ?? []);
  }
  /** Shows files that lie in no folder. */
  async openImported(picked: readonly ImportedFile[]): Promise<void> {
    const added: MediaEntry[] = picked.map((file) => {
      const id = `local/${Date.now().toString(36)}-${file.name}`;
      this.importedBytes.set(id, file.bytes);
      return {
        id,
        name: file.name,
        kind: mediaKindOf(file.name),
        size: file.bytes.byteLength,
        modified: Date.now(),
      };
    });
    const [first] = added;
    if (first) await this.openEntry(first, [...added, ...this.state().siblings]);
  }

  /** Puts the pages of documents, or pictures, behind the page that is shown. */
  async insertFromFiles(): Promise<void> {
    const { activeId, pdf, pageIndex } = this.state();
    if (!pdf) return;
    try {
      for (const { name, bytes } of (await this.bridge.importLocal?.()) ?? []) {
        const added = await pagesFrom(name, bytes, pdf.pages[pageIndex]);
        // Another document may be shown by now.
        if (this.state().activeId === activeId) this.insertPages(added);
      }
    } catch (error) {
      this.notify(
        error instanceof PdfLockedError
          ? phrase('Not inserted: the document is protected with a password')
          : phrase('Not inserted: {reason}', { reason: words(error) }),
      );
    }
  }

  /** Shows one part of the inspector, or puts it away when it is that one already. */
  toggleInspector(tab: InspectorTab): void {
    const { inspector, inspectorTab } = this.state();
    this.set({ inspector: !inspector || inspectorTab !== tab, inspectorTab: tab });
  }

  stepSibling(delta: -1 | 1): void {
    const { siblings, activeId } = this.state();
    if (siblings.length <= 1 || !activeId) return;
    const idx = siblings.findIndex((item) => item.id === activeId);
    const next = siblings[(idx + delta + siblings.length) % siblings.length];
    if (next) void this.openEntry(next, siblings);
  }

  revertOriginal(): void {
    const s = this.state();
    if (s.kind === 'image') {
      this.pushHistory();
      this.set({ photoEdit: DEFAULT_PHOTO_EDIT, dirty: false, comparing: false, cropping: false });
      this.notify(phrase('Reverted to original'));
    } else if (s.activeId) {
      const entry = { id: s.activeId, name: s.name, kind: s.kind };
      void this.load(entry, s.siblings, s.folder);
      this.notify(phrase('Reverted to what was saved'));
    }
  }

  stepZoom(delta: -1 | 0 | 1 | 'fit'): void {
    if (delta === 'fit') return this.set({ zoom: 0 });
    if (delta === 0) return this.set({ zoom: 1 });
    const now = this.state().zoom === 0 ? 1 : this.state().zoom;
    const next =
      delta > 0
        ? (ZOOMS.find((z) => z > now + 0.01) ?? now)
        : (ZOOMS.findLast((z) => z < now - 0.01) ?? now);
    this.set({ zoom: next });
  }

  /** Tells whether all is on the disk now. A photo that cannot keep its format goes beside it. */
  save(): Promise<boolean> {
    this.saving ??= this.saveNow()
      .catch((error: unknown) => {
        this.notify(phrase('Not saved: {reason}', { reason: words(error) }));
        return false;
      })
      .finally(() => {
        this.saving = null;
      });
    return this.saving;
  }

  private async output(): Promise<Output | null> {
    this.notify(phrase('Saving…'));
    // The word is shown before the work, which takes this thread for a while.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return outputOf(this.state(), this.original);
  }

  private async saveNow(): Promise<boolean> {
    const s = this.state();
    if (!s.activeId || !s.dirty) return true;
    const imported = this.importedBytes.has(s.activeId);
    if (imported || !this.bridge.write) {
      const built = await this.output();
      if (!built || !this.bridge.exportLocal) return false;
      await this.bridge.exportLocal(built.name, built.bytes, built.mime);
      if (imported && !built.beside) this.importedBytes.set(s.activeId, built.bytes);
      await this.saved(s, built.beside ? null : built.bytes);
      this.notify(phrase('Exported {name}', { name: built.name }));
      return true;
    }
    const built = await this.output();
    if (!built) return false;
    if (!built.beside) {
      await this.bridge.write(s.activeId, built.bytes);
      await this.saved(s, built.bytes);
      this.notify(phrase('Saved {name}', { name: s.name }));
      return true;
    }
    const { id, name } = await this.freeName(s.activeId, built.name);
    await this.bridge.write(id, built.bytes);
    this.set({ dirty: false });
    const entry: MediaEntry = { id, name, kind: 'image', size: built.bytes.byteLength };
    await this.load(entry, [...s.siblings, entry], s.folder);
    this.notify(phrase('Saved as {name}', { name }));
    return true;
  }

  protected async keepShown(): Promise<void> {
    await this.saving;
    const { activeId, name, dirty } = this.state();
    if (!activeId || !dirty || !this.bridge.write || this.importedBytes.has(activeId)) return;
    const built = await this.output();
    if (!built) return;
    const dot = built.name.lastIndexOf('.');
    const ending = dot < 0 ? '' : built.name.slice(dot);
    const stem = dot < 0 ? name : built.name.slice(0, dot);
    const { id } = await this.freeName(activeId, `${stem} (edited)${ending}`);
    await this.bridge.write(id, built.bytes);
    this.set({ dirty: false });
  }

  /** A name beside a file that nothing has yet. */
  private async freeName(id: string, name: string): Promise<{ id: string; name: string }> {
    const folder = id.slice(0, id.lastIndexOf('/') + 1);
    const listed = await this.bridge.list?.(folder.slice(0, -1) || undefined);
    const taken = new Set((listed ?? this.state().siblings).map((entry) => entry.name));
    const dot = name.lastIndexOf('.');
    let free = name;
    for (let count = 2; taken.has(free); count += 1)
      free = `${name.slice(0, dot)} ${count}${name.slice(dot)}`;
    return { id: `${folder}${free}`, name: free };
  }

  /** The document goes on from what is on the disk now. */
  private async saved(before: ViewerState, bytes: Uint8Array | null): Promise<void> {
    // Another one was opened, or this one was changed again, while it was written.
    const now = this.state();
    if (now.activeId !== before.activeId) return;
    const same = now.photoEdit === before.photoEdit && now.pdf === before.pdf;
    if (bytes === null) return this.set({ dirty: !same });
    if (before.kind === 'image' && same) {
      const entry = { id: before.activeId ?? '', name: before.name, kind: before.kind };
      const patch = await decodeMediaIntoPatch(entry, bytes, now.inspectorTab);
      this.original = bytes;
      this.resetHistory();
      this.set({ ...patch, photoEdit: DEFAULT_PHOTO_EDIT });
    }
    this.set({
      dirty: !same,
      size: bytes.byteLength,
      modified: Date.now(),
      revision: now.revision + 1,
    });
    if (before.activeId) invalidateThumbnails(before.activeId);
  }

  private picture: {
    readonly of: ViewerState['photoEdit'] | ViewerState['pdf'];
    readonly key: string;
    readonly made: Promise<ExportPicture | null>;
  } | null = null;

  /** Drawn once for all the formats and qualities that are tried. */
  private pictureFor({ format, dpi }: ExportChoice): Promise<ExportPicture | null> {
    const s = this.state();
    if (s.kind === 'pdf' && format === 'pdf') return Promise.resolve(null);
    const of = s.kind === 'pdf' ? s.pdf : s.photoEdit;
    const key = `${s.activeId}:${s.revision}:${s.kind === 'pdf' ? `${s.pageIndex}@${dpi}` : ''}`;
    if (this.picture?.of !== of || this.picture.key !== key)
      this.picture = { of, key, made: pictureToExport(s, this.original, dpi) };
    return this.picture.made;
  }

  /** How many bytes the file would have. */
  async measureExport(choice: ExportChoice): Promise<number> {
    const picture = await this.pictureFor(choice);
    return (await exported(this.state(), this.original, picture, choice)).bytes.byteLength;
  }

  async exportAs(choice: ExportChoice): Promise<void> {
    try {
      const picture = await this.pictureFor(choice);
      const { bytes, name, mime } = await exported(this.state(), this.original, picture, choice);
      await this.bridge.exportLocal?.(name, bytes, mime);
      this.picture = null;
      this.set({ exportSheet: null });
      this.notify(phrase('Exported {name}', { name }));
    } catch (error) {
      this.notify(phrase('Not exported: {reason}', { reason: words(error) }));
    }
  }

  /** Asks for the format of a photo or a page; anything else is copied as it is. */
  get canPrint(): boolean {
    const { activeId, kind, locked } = this.state();
    return Boolean(this.bridge.print && activeId) && kind !== 'video' && !locked;
  }
  /** Shows the sheet for printing, with the document as it is now. */
  async printDocument(): Promise<void> {
    const { activeId, dirty } = this.state();
    if (!activeId || !this.canPrint) return;
    try {
      const built = dirty ? await this.output() : null;
      const bytes = built?.bytes ?? this.original ?? (await this.bridge.read(activeId));
      this.bridge.print?.(printable(this.state(), bytes, built?.name));
    } catch (error) {
      this.notify(phrase('Not printed: {reason}', { reason: words(error) }));
    }
  }

  async exportDocument(format?: ExportFormat): Promise<void> {
    const { activeId, dirty, name, kind, bitmap, pdf } = this.state();
    if (!activeId) return;
    if (bitmap || pdf) {
      const own = mimeOf(name) === 'image/jpeg' ? 'jpeg' : 'png';
      return this.set({ exportSheet: format ?? (kind === 'pdf' ? 'pdf' : own) });
    }
    try {
      const built = dirty ? await this.output() : null;
      const bytes = built?.bytes ?? this.original ?? (await this.bridge.read(activeId));
      const target = built?.name ?? name;
      await this.bridge.exportLocal?.(target, bytes, built?.mime ?? mimeOf(name));
      this.notify(phrase('Exported {name}', { name: target }));
    } catch (error) {
      this.notify(phrase('Not exported: {reason}', { reason: words(error) }));
    }
  }
}
