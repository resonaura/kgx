/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  exportDocumentBytes,
  openDocumentBytes,
  readMarkdownBlocks,
  writeHtmlDocument,
} from './formats/index.js';
import { findHits, replaceAllHits, replaceHit, type FindHit } from './model/find.js';
import { blocksToSource, type Block, type ExportFormat } from './model/types.js';
import {
  reasonOf,
  resolveSaveAsFormat,
  resolveSaveTarget,
  type EditorDialog,
  type EditorState,
  type EditorTab,
  type FindState,
  type RecentFile,
  type SaveTarget,
} from './session-types.js';
import { EditorTabs } from './tabs.js';
import { phrase } from '../../locale/phrase.js';

export type { EditorDialog, EditorState, EditorTab, FindState, RecentFile };

const RECENT = 10;
const AUTOSAVE_MS = 1000;

const isEmpty = (tab: EditorTab): boolean => {
  const { blocks } = tab.writer.state().draft;
  return blocks.every((block) => block.type === 'text' && block.runs.every(({ text }) => !text));
};
const sameBytes = (one: Uint8Array | undefined, other: Uint8Array): boolean =>
  one?.length === other.length && one.every((byte, index) => byte === other[index]);
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/')) || '/';

/** The documents of the editor with their files: opening, saving, closing and finding. */
export class EditorSession extends EditorTabs {
  /** The bytes of each path as they were read or written last. */
  private readonly known = new Map<string, Uint8Array>();
  private readonly watched = new Map<string, () => void>();
  private readonly autoSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

  protected override onDraftChanged(id: string): void {
    if (!this.state().preferences.autoSave || !this.host.disk) return;
    const tab = this.tabOf(id);
    if (!tab?.path || !tab.dirty) return;
    const prev = this.autoSaveTimers.get(id);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.autoSaveTimers.delete(id);
      const current = this.tabOf(id);
      if (current?.path && current.dirty && this.state().preferences.autoSave) {
        void this.save(id, false);
      }
    }, AUTOSAVE_MS);
    this.autoSaveTimers.set(id, timer);
  }

  /** Whether files are picked in the window itself, since the system has no dialog for it. */
  get picksInside(): boolean {
    return this.host.disk !== undefined && this.host.systemDialogs !== true;
  }

  askToOpen(): void {
    if (this.picksInside) this.set({ dialog: { kind: 'open-disk' } });
    else void this.openFromHost();
  }

  askToSaveAs(id = this.activeTab().id, thenClose = false): void {
    if (this.picksInside) this.set({ dialog: { kind: 'save-as', tabId: id, thenClose } });
    else void this.saveByHost(id, thenClose);
  }

  async openBytes(name: string, bytes: Uint8Array, path?: string): Promise<EditorTab> {
    const open = path === undefined ? undefined : this.tabAt(path);
    if (open) {
      this.selectTab(open.id);
      return open;
    }
    const decoded = await openDocumentBytes(name, bytes, this.state().preferences.indent);
    // It may have been opened twice at once.
    const again = path === undefined ? undefined : this.tabAt(path);
    if (again) {
      this.selectTab(again.id);
      return again;
    }
    const { mode, format, language, indent, eol, blocks } = decoded;
    const tab = this.make({
      name,
      ...(path === undefined ? {} : { path }),
      mode,
      format,
      language,
      languageAuto: format === 'txt',
      indent,
      eol,
      blocks,
    });
    const { tabs, focusNonce } = this.state();
    const [only] = tabs;
    const untouched =
      tabs.length === 1 && only && !only.dirty && !only.path && only.name.startsWith('Untitled');
    this.set({
      tabs: untouched ? [tab] : [...tabs, tab],
      activeId: tab.id,
      find: null,
      notice: null,
      focusNonce: focusNonce + 1,
    });
    if (path !== undefined) {
      this.known.set(path, bytes);
      this.remember(path);
      this.watch(path);
    }
    return tab;
  }

  private tabAt(path: string): EditorTab | undefined {
    return this.state().tabs.find((tab) => tab.path === path);
  }

  private remember(path: string): void {
    const { recent } = this.state();
    const rest = recent.filter((file) => file.path !== path);
    this.set({ recent: [{ name: nameOf(path), path }, ...rest].slice(0, RECENT) });
    this.keepSoon();
  }

  async openPath(path: string): Promise<EditorTab | null> {
    const { disk } = this.host;
    if (!disk) return null;
    try {
      return await this.openBytes(nameOf(path) || 'Untitled.txt', await disk.read(path), path);
    } catch (error) {
      this.set({
        notice: phrase('Could not open {name}: {reason}', {
          name: nameOf(path),
          reason: reasonOf(error),
        }),
        recent: this.state().recent.filter((file) => file.path !== path),
      });
      return null;
    }
  }

  async openFromHost(): Promise<void> {
    try {
      for (const { name, bytes, path } of await this.host.open()) {
        await this.openBytes(name, bytes, path);
      }
    } catch (error) {
      this.set({
        notice: phrase('Could not open the file: {reason}', { reason: reasonOf(error) }),
      });
    }
  }

  /** Another program may write the file too. What the person has typed here is never replaced. */
  private watch(path: string): void {
    const { disk } = this.host;
    if (!disk?.watch || this.watched.has(path)) return;
    const look = async (): Promise<void> => {
      const tab = this.tabAt(path);
      if (!tab) {
        this.unwatch(path);
        return;
      }
      if (!(await disk.exists(path))) return;
      const bytes = await disk.read(path);
      if (sameBytes(this.known.get(path), bytes)) return;
      this.known.set(path, bytes);
      if (this.tabOf(tab.id)?.dirty !== false) {
        this.set({
          notice: phrase('Another program changed {name}. Saving replaces its version.', {
            name: tab.name,
          }),
        });
        return;
      }
      const { blocks } = await openDocumentBytes(tab.name, bytes, tab.indent);
      if (this.tabOf(tab.id)?.dirty !== false) return;
      tab.writer.replace(blocks, true);
      this.settle(tab.id, blocks);
    };
    const stop = disk.watch(folderOf(path), () => {
      look().catch((error: unknown) => {
        this.set({
          notice: phrase('Could not read {name}: {reason}', {
            name: nameOf(path),
            reason: reasonOf(error),
          }),
        });
      });
    });
    this.watched.set(path, stop);
  }

  private unwatch(path: string): void {
    this.watched.get(path)?.();
    this.watched.delete(path);
    this.known.delete(path);
  }

  override discardTab(id: string): void {
    const timer = this.autoSaveTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.autoSaveTimers.delete(id);
    }
    const path = this.tabOf(id)?.path;
    super.discardTab(id);
    if (path !== undefined && !this.tabAt(path)) this.unwatch(path);
  }

  /** Closes the document, and asks first where something would be lost. */
  closeTab(id: string): void {
    const tab = this.tabOf(id);
    if (!tab?.dirty || (tab.path === undefined && isEmpty(tab))) {
      this.discardTab(id);
      return;
    }
    this.selectTab(id);
    this.set({ dialog: { kind: 'close', tabId: id } });
  }

  /** Saves the document where it is, or asks for a place. */
  async save(id = this.activeTab().id, thenClose = false): Promise<void> {
    const tab = this.tabOf(id);
    if (!tab) return;
    const { path, name, format } = resolveSaveTarget(tab);
    if (path === undefined || !this.host.disk) {
      this.askToSaveAs(id, thenClose);
      return;
    }
    const target: SaveTarget = { tabId: id, path, format, thenClose };
    // An old document is saved in a newer format, beside itself.
    if (path !== tab.path && (await this.host.disk.exists(path))) {
      this.set({ dialog: { kind: 'replace', name, target } });
    } else await this.writeTo(target);
  }

  saveActive(): Promise<void> {
    return this.save();
  }

  /** Saves the document under a new name, and asks before it takes the place of another file. */
  async saveToDisk(
    id: string,
    folder: string,
    fileName: string,
    { format, thenClose = false }: { format?: ExportFormat; thenClose?: boolean } = {},
  ): Promise<void> {
    const tab = this.tabOf(id);
    const clean = fileName.trim().replaceAll('/', '-');
    if (!tab || clean === '') return;
    const { finalName, format: chosen } = resolveSaveAsFormat(clean, tab.mode, format);
    const path = `${folder.replace(/\/+$/, '')}/${finalName}`;
    const target: SaveTarget = { tabId: id, path, format: chosen, thenClose };
    try {
      if (path !== tab.path && (await this.host.disk?.exists(path)) === true) {
        this.set({ dialog: { kind: 'replace', name: finalName, target } });
      } else await this.writeTo(target);
    } catch (error) {
      this.set({
        notice: phrase('Could not save {name}: {reason}', {
          name: finalName,
          reason: reasonOf(error),
        }),
      });
    }
  }

  async writeTo({ tabId, path, format, thenClose }: SaveTarget): Promise<void> {
    const tab = this.tabOf(tabId);
    const { disk } = this.host;
    if (!tab || !disk) return;
    const name = nameOf(path);
    const { blocks } = tab.writer.state().draft;
    try {
      const { bytes } = await exportDocumentBytes(name, blocks, tab.mode, format, tab.eol);
      const before = this.known.get(path);
      // The watch may tell of it before the write is done.
      this.known.set(path, bytes);
      try {
        await disk.write(path, bytes);
      } catch (error) {
        if (before) this.known.set(path, before);
        else this.known.delete(path);
        throw error;
      }
      this.landed(tab, blocks, path, tab.mode === 'rich' ? format : tab.format);
      if (thenClose && this.tabOf(tabId)?.dirty === false) this.discardTab(tabId);
    } catch (error) {
      this.set({
        notice: phrase('Could not save {name}: {reason}', { name, reason: reasonOf(error) }),
      });
    }
  }

  /** The document is in the file `path` now. */
  private landed(
    tab: EditorTab,
    blocks: readonly Block[],
    path: string,
    format: EditorTab['format'],
  ): void {
    if (nameOf(path) !== tab.name) this.rename(tab.id, nameOf(path));
    this.settle(tab.id, blocks, { path, ...(tab.mode === 'rich' ? { format } : {}) });
    if (tab.path !== undefined && tab.path !== path) this.unwatch(tab.path);
    this.remember(path);
    this.watch(path);
    this.set({ notice: null });
  }

  /** The dialog of the system, or a download where the page has nothing else. */
  private async saveByHost(id: string, thenClose: boolean): Promise<void> {
    const tab = this.tabOf(id);
    if (!tab) return;
    const { name, format } = resolveSaveTarget(tab);
    const { blocks } = tab.writer.state().draft;
    try {
      const { bytes, mime } = await exportDocumentBytes(name, blocks, tab.mode, format, tab.eol);
      const saved = await this.host.save(name, bytes, mime);
      if (!saved) return;
      if (saved.path === undefined) this.settle(id, blocks, { name });
      else {
        const chosen = resolveSaveAsFormat(nameOf(saved.path), tab.mode).format;
        // The person may have chosen another format by the ending of the name.
        if (chosen !== format) {
          await this.writeTo({ tabId: id, path: saved.path, format: chosen, thenClose });
          return;
        }
        this.known.set(saved.path, bytes);
        this.landed(tab, blocks, saved.path, format);
      }
      if (thenClose && this.tabOf(id)?.dirty === false) this.discardTab(id);
    } catch (error) {
      this.set({
        notice: phrase('Could not save {name}: {reason}', { name, reason: reasonOf(error) }),
      });
    }
  }

  /** A document on the disk is renamed there too. */
  async renameTab(id: string, nextName: string): Promise<void> {
    const tab = this.tabOf(id);
    const name = nextName.trim().replaceAll('/', '-');
    if (!tab || name === '' || name === tab.name) return;
    const { disk } = this.host;
    if (tab.path === undefined || !disk) {
      this.rename(id, name);
      return;
    }
    const path = `${folderOf(tab.path).replace(/\/$/, '')}/${name}`;
    try {
      if (await disk.exists(path)) throw new Error('There is a file with this name already.');
      await disk.move(tab.path, path);
    } catch (error) {
      this.set({
        notice: phrase('Could not rename {name}: {reason}', {
          name: tab.name,
          reason: reasonOf(error),
        }),
      });
      return;
    }
    const bytes = this.known.get(tab.path);
    this.unwatch(tab.path);
    if (bytes) this.known.set(path, bytes);
    this.rename(id, name);
    this.updateTab(id, (now) => ({ ...now, path }));
    this.set({ recent: this.state().recent.filter((file) => file.path !== tab.path) });
    this.remember(path);
    this.watch(path);
  }

  async exportActive(format: ExportFormat): Promise<void> {
    const tab = this.activeTab();
    const stem = tab.name.replace(/\.[^.]+$/, '') || 'Document';
    try {
      const { blocks } = tab.writer.state().draft;
      const made = await exportDocumentBytes(stem, blocks, tab.mode, format, tab.eol);
      const name = `${stem}.${made.extension}`;
      const saved = await this.host.save(name, made.bytes, made.mime);
      if (saved) this.set({ notice: phrase('Exported {name}', { name: saved.path ?? name }) });
    } catch (error) {
      this.set({ notice: phrase('Export failed: {reason}', { reason: reasonOf(error) }) });
    }
  }

  printActive(): void {
    const { mode, language, name, writer } = this.activeTab();
    const { blocks } = writer.state().draft;
    const markdown = mode !== 'rich' && language === 'markdown';
    this.host.print?.(
      writeHtmlDocument(name, markdown ? readMarkdownBlocks(blocksToSource(blocks, 'lf')) : blocks),
      name,
    );
  }

  openFind(showReplace = false): void {
    const { find } = this.state();
    this.set({
      find: find
        ? { ...find, showReplace: showReplace || find.showReplace }
        : {
            query: '',
            replace: '',
            caseSensitive: false,
            wholeWord: false,
            regex: false,
            showReplace,
            index: 0,
          },
    });
  }

  closeFind(): void {
    this.set({ find: null });
    this.focusEditor();
  }

  setFind(patch: Partial<FindState>): void {
    const { find } = this.state();
    if (find) this.set({ find: { ...find, ...patch } });
  }

  hits(): readonly FindHit[] {
    const { find } = this.state();
    return find && find.query !== ''
      ? findHits(this.activeTab().writer.state().draft.blocks, find)
      : [];
  }

  findStep(by: -1 | 1): void {
    const { find } = this.state();
    const list = this.hits();
    if (!find) return;
    const index = (find.index + by + list.length) % list.length;
    const hit = list[index];
    if (!hit) return;
    this.set({ find: { ...find, index } });
    this.activeTab().writer.choose({
      anchor: { block: hit.block, at: hit.from },
      head: { block: hit.block, at: hit.to },
    });
  }

  replaceCurrent(): void {
    const { find } = this.state();
    const list = this.hits();
    const hit = find && list[Math.min(find.index, list.length - 1)];
    if (hit) this.activeTab().writer.act((draft) => replaceHit(draft, hit, find.replace));
  }

  replaceAll(): void {
    const { find } = this.state();
    if (!find || find.query === '') return;
    let count = 0;
    this.activeTab().writer.act((draft) => {
      const result = replaceAllHits(draft, find, find.replace);
      count = result.count;
      return result.draft;
    });
    this.set({
      notice:
        count === 0
          ? phrase('Nothing was found to replace')
          : phrase('Matches replaced: {count}', { count }),
    });
  }

  /** Keeps what is not saved and stops looking at the disk. */
  end(): void {
    this.keep();
    for (const timer of this.autoSaveTimers.values()) clearTimeout(timer);
    this.autoSaveTimers.clear();
    for (const path of this.watched.keys()) this.unwatch(path);
  }
}
