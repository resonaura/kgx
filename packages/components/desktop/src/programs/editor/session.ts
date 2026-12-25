/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import {
  exportDocumentBytes,
  openDocumentBytes,
  readMarkdownBlocks,
  writeHtmlDocument,
} from './formats/index.js';
import type { EditorHost } from './host.js';
import { caret } from './model/choice.js';
import { detectDocument } from './model/detect.js';
import { reindentDocument } from './model/edit.js';
import { findHits, replaceAllHits, replaceHit, type FindHit } from './model/find.js';
import {
  blocksToSource,
  DEFAULT_PREFERENCES,
  type Draft,
  type EditorPreferences,
  type ExportFormat,
  type IndentConfig,
  type LineEnding,
  type MarkdownView,
} from './model/types.js';
import {
  buildBlankOrTemplateTab,
  convertTabRichPlain,
  createEditorTab,
  readSavedPreferences,
  reasonOf,
  resolveSaveAsFormat,
  resolveSaveTarget,
  ZOOMS,
  type EditorDialog,
  type EditorState,
  type EditorTab,
  type FindState,
  type RecentFile,
} from './session-types.js';

export type { EditorDialog, EditorState, EditorTab, FindState, RecentFile };

/** Stateful multi-document Editor session shared across views, menus and host adapters. */
export class EditorSession {
  readonly store = createValue<EditorState>({
    tabs: [],
    activeId: '',
    preferences: DEFAULT_PREFERENCES,
    find: null,
    dialog: null,
    notice: null,
    zoom: 1,
    sidebarTab: 'outline',
    focusNonce: 0,
    recent: [],
  });

  private detectTimer: ReturnType<typeof setTimeout> | undefined;
  private untitledCounter = 1;

  constructor(
    readonly host: EditorHost,
    private readonly prefsStore?: StorePort,
  ) {
    const preferences = readSavedPreferences(prefsStore);
    const first = buildBlankOrTemplateTab(preferences, (id) => this.onTabBlocksChanged(id), {
      first: true,
    });
    this.store.set((prev) => ({ ...prev, preferences, tabs: [first], activeId: first.id }));
  }

  state = (): EditorState => this.store.state();

  activeTab(): EditorTab {
    const { tabs, activeId } = this.store.state();
    return tabs.find((tab) => tab.id === activeId) ?? tabs[0]!;
  }

  private onTabBlocksChanged(tabId: string): void {
    this.updateTab(tabId, (tab) => (tab.dirty ? tab : { ...tab, dirty: true }));
    this.scheduleAutoDetect(tabId);
  }

  private scheduleAutoDetect(tabId: string): void {
    clearTimeout(this.detectTimer);
    this.detectTimer = setTimeout(() => {
      const { preferences, tabs } = this.store.state();
      if (!preferences.autoDetectLanguage) return;
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab || tab.mode === 'rich' || !tab.languageAuto) return;
      const source = blocksToSource(tab.writer.state().draft.blocks, 'lf');
      const detected = detectDocument(tab.name, source);
      if (detected.language !== tab.language || detected.mode !== tab.mode) {
        this.updateTab(tabId, (cur) => ({
          ...cur,
          mode: detected.mode === 'rich' ? cur.mode : detected.mode,
          format: detected.mode === 'rich' ? cur.format : detected.format,
          language: detected.language,
          markdownView:
            detected.language === 'markdown' && cur.language !== 'markdown'
              ? 'split'
              : cur.markdownView,
        }));
      }
    }, 260);
  }

  private updateTab(id: string, change: (tab: EditorTab) => EditorTab): void {
    this.store.set((state) => ({
      ...state,
      tabs: state.tabs.map((tab) => (tab.id === id ? change(tab) : tab)),
    }));
  }

  set(patch: Partial<EditorState>): void {
    this.store.set((state) => ({ ...state, ...patch }));
  }

  prefer(patch: Partial<EditorPreferences>): void {
    const next = { ...this.store.state().preferences, ...patch };
    this.store.set((state) => ({ ...state, preferences: next }));
    try {
      this.prefsStore?.save(JSON.stringify(next));
    } catch {
      // Ignore disabled or full browser storage.
    }
  }

  focusEditor(): void {
    this.store.set((state) => ({ ...state, focusNonce: state.focusNonce + 1 }));
  }

  act(change: (draft: Draft) => Draft): void {
    this.activeTab().writer.act(change);
  }

  newDocument(mode?: 'rich' | 'plain', templateId?: string): EditorTab {
    const { preferences } = this.store.state();
    if (!templateId) this.untitledCounter += 1;
    const tab = buildBlankOrTemplateTab(preferences, (id) => this.onTabBlocksChanged(id), {
      ...(mode ? { mode } : {}),
      ...(templateId ? { templateId } : { index: this.untitledCounter }),
    });
    this.store.set((state) => ({
      ...state,
      tabs: [...state.tabs, tab],
      activeId: tab.id,
      find: null,
      focusNonce: state.focusNonce + 1,
    }));
    return tab;
  }

  selectTab(id: string): void {
    this.store.set((state) => ({ ...state, activeId: id, focusNonce: state.focusNonce + 1 }));
  }

  closeTab(id: string): void {
    const { tabs, activeId, preferences } = this.store.state();
    if (tabs.length <= 1) {
      const fresh = buildBlankOrTemplateTab(preferences, (tabId) => this.onTabBlocksChanged(tabId));
      this.store.set((state) => ({ ...state, tabs: [fresh], activeId: fresh.id, find: null }));
      return;
    }
    const idx = tabs.findIndex((t) => t.id === id);
    const nextTabs = tabs.filter((t) => t.id !== id);
    const nextActive =
      activeId === id
        ? (nextTabs[Math.min(idx, nextTabs.length - 1)]?.id ?? nextTabs[0]!.id)
        : activeId;
    this.store.set((state) => ({ ...state, tabs: nextTabs, activeId: nextActive }));
  }

  renameTab(id: string, nextName: string): void {
    const clean = nextName.trim();
    if (!clean) return;
    const tab = this.store.state().tabs.find((t) => t.id === id);
    if (!tab) return;
    if (tab.mode !== 'rich') {
      const detected = detectDocument(clean, blocksToSource(tab.writer.state().draft.blocks, 'lf'));
      this.updateTab(id, (cur) => ({
        ...cur,
        name: clean,
        ...(detected.mode !== 'rich'
          ? {
              mode: detected.mode,
              format: detected.format,
              language: detected.language,
              languageAuto: detected.confidence !== 'filename',
            }
          : {}),
      }));
      return;
    }
    this.updateTab(id, (cur) => ({ ...cur, name: clean }));
  }

  async openBytes(name: string, bytes: Uint8Array, path?: string): Promise<EditorTab> {
    if (path) {
      const existing = this.store.state().tabs.find((t) => t.path === path);
      if (existing) {
        this.selectTab(existing.id);
        return existing;
      }
    }
    const decoded = await openDocumentBytes(name, bytes, this.store.state().preferences.indent);
    const tab = createEditorTab(
      {
        name,
        ...(path ? { path } : {}),
        mode: decoded.mode,
        format: decoded.format,
        language: decoded.language,
        languageAuto: decoded.format === 'txt',
        indent: decoded.indent,
        eol: decoded.eol,
        blocks: decoded.blocks,
        dirty: false,
      },
      (id) => this.onTabBlocksChanged(id),
    );
    this.store.set((state) => {
      const only = state.tabs.length === 1 ? state.tabs[0] : undefined;
      const replacePristine =
        only !== undefined && !only.dirty && !only.path && only.name.startsWith('Untitled');
      const tabs = replacePristine ? [tab] : [...state.tabs, tab];
      const recent = path
        ? [{ name, path }, ...state.recent.filter((r) => r.path !== path)].slice(0, 10)
        : state.recent;
      return {
        ...state,
        tabs,
        activeId: tab.id,
        recent,
        notice: null,
        focusNonce: state.focusNonce + 1,
      };
    });
    return tab;
  }

  async openPath(path: string): Promise<EditorTab | null> {
    const disk = this.host.disk;
    if (!disk) return null;
    try {
      const bytes = await disk.read(path);
      return await this.openBytes(path.split('/').pop() || 'Untitled.txt', bytes, path);
    } catch (error) {
      this.set({ notice: `Could not open ${path}: ${reasonOf(error)}` });
      return null;
    }
  }

  async openFromHost(): Promise<void> {
    try {
      const files = await this.host.open();
      for (const file of files) await this.openBytes(file.name, file.bytes, file.path);
    } catch (error) {
      this.set({ notice: `Could not open file: ${reasonOf(error)}` });
    }
  }

  async saveActive(): Promise<void> {
    const tab = this.activeTab();
    const target = resolveSaveTarget(tab);
    try {
      const exported = await exportDocumentBytes(
        target.name,
        tab.writer.state().draft.blocks,
        tab.mode,
        target.format,
        tab.eol,
      );
      if (target.path && this.host.disk) {
        await this.host.disk.write(target.path, exported.bytes);
        this.updateTab(tab.id, (cur) => ({
          ...cur,
          name: target.name,
          ...(target.path ? { path: target.path } : {}),
          format: target.upgradedDoc ? 'docx' : cur.format,
          dirty: false,
        }));
      } else {
        await this.host.save(target.name, exported.bytes, exported.mime);
        this.updateTab(tab.id, (cur) => ({ ...cur, name: target.name, dirty: false }));
      }
      this.set({ notice: `Saved ${target.name}` });
    } catch (error) {
      this.set({ notice: `Could not save ${target.name}: ${reasonOf(error)}` });
    }
  }

  async saveToDisk(folder: string, fileName: string, format?: ExportFormat): Promise<void> {
    const tab = this.activeTab();
    const clean = fileName.trim();
    if (!clean) return;
    const { finalName, format: chosen } = resolveSaveAsFormat(clean, tab.mode, format);
    const exported = await exportDocumentBytes(
      finalName,
      tab.writer.state().draft.blocks,
      tab.mode,
      chosen,
      tab.eol,
    );
    if (this.host.disk) {
      const fullPath = `${folder.replace(/\/+$/, '')}/${finalName}`;
      await this.host.disk.write(fullPath, exported.bytes);
      this.updateTab(tab.id, (cur) => ({ ...cur, name: finalName, path: fullPath, dirty: false }));
      this.set({ notice: `Saved to ${fullPath}` });
    } else {
      await this.host.save(finalName, exported.bytes, exported.mime);
      this.updateTab(tab.id, (cur) => ({ ...cur, name: finalName, dirty: false }));
    }
  }

  async exportActive(format: ExportFormat): Promise<void> {
    const tab = this.activeTab();
    try {
      const stem = tab.name.replace(/\.[^.]+$/, '') || 'Document';
      const exported = await exportDocumentBytes(
        stem,
        tab.writer.state().draft.blocks,
        tab.mode,
        format,
        tab.eol,
      );
      await this.host.save(`${stem}.${exported.extension}`, exported.bytes, exported.mime);
      this.set({ notice: `Exported ${stem}.${exported.extension}` });
    } catch (error) {
      this.set({ notice: `Export failed: ${reasonOf(error)}` });
    }
  }

  printActive(): void {
    if (!this.host.print) return;
    const tab = this.activeTab();
    const blocks =
      tab.mode === 'rich'
        ? tab.writer.state().draft.blocks
        : tab.language === 'markdown'
          ? readMarkdownBlocks(blocksToSource(tab.writer.state().draft.blocks, 'lf'))
          : tab.writer.state().draft.blocks;
    this.host.print(writeHtmlDocument(tab.name, blocks));
  }

  toggleRichPlain(): void {
    const tab = this.activeTab();
    const { blocks, patch } = convertTabRichPlain(tab);
    tab.writer.replace(blocks, false);
    this.updateTab(tab.id, (cur) => ({ ...cur, ...patch }));
    this.focusEditor();
  }

  setLanguage(language: string | 'auto'): void {
    const tab = this.activeTab();
    if (language === 'auto') {
      const detected = detectDocument(
        tab.name,
        blocksToSource(tab.writer.state().draft.blocks, 'lf'),
      );
      this.updateTab(tab.id, (cur) => ({
        ...cur,
        mode: detected.mode === 'rich' ? cur.mode : detected.mode,
        language: detected.language,
        languageAuto: true,
        markdownView: detected.language === 'markdown' ? 'split' : 'edit',
      }));
      return;
    }
    this.updateTab(tab.id, (cur) => ({
      ...cur,
      mode: language === 'plaintext' ? 'plain' : 'code',
      format: language === 'markdown' ? 'md' : language === 'plaintext' ? 'txt' : 'code',
      language,
      languageAuto: false,
      markdownView: language === 'markdown' ? 'split' : 'edit',
    }));
  }

  setIndent(next: IndentConfig, convertExisting = false): void {
    const tab = this.activeTab();
    if (convertExisting && tab.mode !== 'rich') {
      tab.writer.act((draft) => reindentDocument(draft, tab.indent.width, next));
    }
    this.updateTab(tab.id, (cur) => ({ ...cur, indent: next }));
    this.prefer({ indent: next });
  }

  setEol(eol: LineEnding): void {
    this.updateTab(this.activeTab().id, (cur) => ({ ...cur, eol, dirty: true }));
  }

  setMarkdownView(markdownView: MarkdownView): void {
    this.updateTab(this.activeTab().id, (cur) => ({ ...cur, markdownView }));
  }

  zoom(by: -1 | 0 | 1): void {
    const cur = this.store.state().zoom;
    const next =
      by === 0
        ? 1
        : by > 0
          ? (ZOOMS.find((step) => step > cur + 0.01) ?? cur)
          : (ZOOMS.findLast((step) => step < cur - 0.01) ?? cur);
    this.set({ zoom: next });
  }

  openFind(showReplace = false): void {
    const existing = this.store.state().find;
    this.set({
      find: existing
        ? { ...existing, showReplace: showReplace || existing.showReplace }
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
    const cur = this.store.state().find;
    if (cur) this.set({ find: { ...cur, ...patch } });
  }

  hits(): readonly FindHit[] {
    const { find } = this.store.state();
    return find && find.query !== ''
      ? findHits(this.activeTab().writer.state().draft.blocks, find)
      : [];
  }

  findStep(by: -1 | 1): void {
    const { find } = this.store.state();
    const list = this.hits();
    if (!find || list.length === 0) return;
    const nextIdx = (find.index + by + list.length) % list.length;
    const hit = list[nextIdx]!;
    this.set({ find: { ...find, index: nextIdx } });
    this.activeTab().writer.choose({
      anchor: { block: hit.block, at: hit.from },
      head: { block: hit.block, at: hit.to },
    });
  }

  replaceCurrent(): void {
    const { find } = this.store.state();
    const list = this.hits();
    if (!find || list.length === 0) return;
    const hit = list[Math.min(find.index, list.length - 1)]!;
    this.activeTab().writer.act((draft) => replaceHit(draft, hit, find.replace));
  }

  replaceAll(): void {
    const { find } = this.store.state();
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
          ? 'No matches replaced'
          : `Replaced ${count} occurrence${count === 1 ? '' : 's'}`,
    });
  }

  goToLine(lineNumber: number): void {
    const blocks = this.activeTab().writer.state().draft.blocks;
    const target = blocks[Math.max(0, Math.min(blocks.length - 1, lineNumber - 1))];
    if (!target) return;
    this.activeTab().writer.choose(caret({ block: target.id, at: 0 }));
    this.focusEditor();
  }

  jumpToBlock(blockId: string): void {
    this.activeTab().writer.choose(caret({ block: blockId, at: 0 }));
    this.focusEditor();
  }
}
