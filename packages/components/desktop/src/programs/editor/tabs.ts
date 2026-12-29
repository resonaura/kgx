/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import type { EditorHost } from './host.js';
import { keptText, readKept } from './keep.js';
import { caret } from './model/choice.js';
import { detectDocument } from './model/detect.js';
import { reindentDocument } from './model/edit.js';
import {
  blocksToSource,
  DEFAULT_PREFERENCES,
  type Block,
  type Draft,
  type EditorPreferences,
  type IndentConfig,
  type LineEnding,
  type MarkdownView,
} from './model/types.js';
import {
  buildBlankOrTemplateTab,
  convertTabRichPlain,
  createEditorTab,
  ZOOMS,
  type EditorState,
  type EditorTab,
  type TabInit,
} from './session-types.js';
import { phrase } from '../../locale/phrase.js';

const KEEP_MS = 700;
const DETECT_MS = 260;

/** The documents that are open and how they look, whatever disk they come from. */
export class EditorTabs {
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

  private detecting: ReturnType<typeof setTimeout> | undefined;
  private keeping: ReturnType<typeof setTimeout> | undefined;
  private untitled = 1;
  /** What each document has on the disk. Undone to it, a document is saved again. */
  private readonly saved = new Map<string, readonly Block[]>();

  constructor(
    readonly host: EditorHost,
    private readonly kept?: StorePort,
  ) {
    const found = readKept(kept);
    const preferences = found?.preferences ?? DEFAULT_PREFERENCES;
    const drafts = (found?.drafts ?? []).map((draft) => this.make(draft));
    const tabs = drafts.length > 0 ? drafts : [this.blank(preferences)];
    this.set({ preferences, recent: found?.recent ?? [], tabs, activeId: tabs.at(-1)?.id ?? '' });
  }

  state = (): EditorState => this.store.state();

  activeTab(): EditorTab {
    const { tabs, activeId } = this.store.state();
    const tab = tabs.find(({ id }) => id === activeId) ?? tabs[0];
    if (!tab) throw new Error('The editor always has a document.');
    return tab;
  }

  protected tabOf(id: string): EditorTab | undefined {
    return this.store.state().tabs.find((tab) => tab.id === id);
  }

  private blank(preferences: EditorPreferences): EditorTab {
    const tab = buildBlankOrTemplateTab(preferences, (id) => this.changed(id));
    this.saved.set(tab.id, tab.writer.state().draft.blocks);
    return tab;
  }

  protected make(init: TabInit): EditorTab {
    const tab = createEditorTab(
      {
        ...init,
        markdownView: init.markdownView ?? this.store.state().preferences.markdownView,
      },
      (id) => this.changed(id),
    );
    if (init.dirty !== true) this.saved.set(tab.id, tab.writer.state().draft.blocks);
    return tab;
  }

  protected onDraftChanged(_id: string): void {}

  private changed(id: string): void {
    const tab = this.tabOf(id);
    if (!tab) return;
    const dirty = tab.writer.state().draft.blocks !== this.saved.get(id);
    if (dirty !== tab.dirty) this.updateTab(id, (now) => ({ ...now, dirty }));
    this.detect(id);
    this.keepSoon();
    this.onDraftChanged(id);
  }

  /** `blocks` are on the disk now. The person may have typed on while they were written. */
  protected settle(id: string, blocks: readonly Block[], patch: Partial<EditorTab> = {}): void {
    this.saved.set(id, blocks);
    this.updateTab(id, (tab) => ({
      ...tab,
      ...patch,
      dirty: tab.writer.state().draft.blocks !== blocks,
    }));
    this.keepSoon();
  }

  /** The same text would be another file now, so that no undo makes it a saved one. */
  private touch(id: string, patch: Partial<EditorTab>): void {
    this.saved.delete(id);
    this.updateTab(id, (tab) => ({ ...tab, ...patch, dirty: true }));
    this.keepSoon();
  }

  private detect(id: string): void {
    clearTimeout(this.detecting);
    this.detecting = setTimeout(() => {
      const tab = this.tabOf(id);
      if (!this.store.state().preferences.autoDetectLanguage) return;
      if (!tab || tab.mode === 'rich' || !tab.languageAuto) return;
      const found = detectDocument(tab.name, blocksToSource(tab.writer.state().draft.blocks, 'lf'));
      if (found.language === tab.language && found.mode === tab.mode) return;
      this.updateTab(id, (now) => ({
        ...now,
        ...(found.mode === 'rich' ? {} : { mode: found.mode, format: found.format }),
        language: found.language,
        ...(found.language === 'markdown' && now.language !== 'markdown'
          ? { markdownView: this.store.state().preferences.markdownView }
          : {}),
      }));
    }, DETECT_MS);
  }

  protected updateTab(id: string, change: (tab: EditorTab) => EditorTab): void {
    this.store.set((state) => ({
      ...state,
      tabs: state.tabs.map((tab) => (tab.id === id ? change(tab) : tab)),
    }));
  }

  set(patch: Partial<EditorState>): void {
    this.store.set((state) => ({ ...state, ...patch }));
  }

  prefer(patch: Partial<EditorPreferences>): void {
    this.set({ preferences: { ...this.store.state().preferences, ...patch } });
    this.keepSoon();
  }

  protected keepSoon(): void {
    clearTimeout(this.keeping);
    this.keeping = setTimeout(() => this.keep(), KEEP_MS);
  }

  /** Keeps what is not saved for the next time the program starts. */
  keep(): void {
    clearTimeout(this.keeping);
    if (!this.kept) return;
    const { preferences, recent, tabs } = this.store.state();
    const { text, whole } = keptText(preferences, recent, tabs);
    try {
      this.kept.save(text);
    } catch (error) {
      this.set({
        notice: phrase('Changes that are not saved may be lost: {reason}', {
          reason: String(error),
        }),
      });
      return;
    }
    if (!whole)
      this.set({ notice: phrase('This text is long. Save it, or it is lost with the window.') });
  }

  focusEditor(): void {
    this.set({ focusNonce: this.store.state().focusNonce + 1 });
  }

  act(change: (draft: Draft) => Draft): void {
    this.activeTab().writer.act(change);
  }

  newDocument(mode?: 'rich' | 'plain', templateId?: string): EditorTab {
    if (templateId === undefined) this.untitled += 1;
    const { preferences, tabs, focusNonce } = this.store.state();
    const tab = buildBlankOrTemplateTab(preferences, (id) => this.changed(id), {
      ...(mode ? { mode } : {}),
      ...(templateId === undefined ? { index: this.untitled } : { templateId }),
    });
    this.saved.set(tab.id, tab.writer.state().draft.blocks);
    this.set({ tabs: [...tabs, tab], activeId: tab.id, find: null, focusNonce: focusNonce + 1 });
    return tab;
  }

  selectTab(id: string): void {
    this.set({ activeId: id, focusNonce: this.store.state().focusNonce + 1 });
  }

  /** Closes the document with what was not saved in it. */
  discardTab(id: string): void {
    const { tabs, activeId, preferences, find } = this.store.state();
    const at = tabs.findIndex((tab) => tab.id === id);
    if (at < 0) return;
    const rest = tabs.filter((tab) => tab.id !== id);
    const left = rest.length > 0 ? rest : [this.blank(preferences)];
    const next = activeId === id ? left[Math.min(at, left.length - 1)]?.id : activeId;
    this.saved.delete(id);
    this.set({ tabs: left, activeId: next ?? '', find: activeId === id ? null : find });
    this.keepSoon();
  }

  protected rename(id: string, name: string): void {
    const tab = this.tabOf(id);
    if (!tab) return;
    const found =
      tab.mode === 'rich'
        ? null
        : detectDocument(name, blocksToSource(tab.writer.state().draft.blocks, 'lf'));
    this.updateTab(id, (now) => ({
      ...now,
      name,
      ...(found && found.mode !== 'rich'
        ? {
            mode: found.mode,
            format: found.format,
            language: found.language,
            languageAuto: found.confidence !== 'filename',
          }
        : {}),
    }));
  }

  toggleRichPlain(): void {
    const tab = this.activeTab();
    const { blocks, patch } = convertTabRichPlain(tab);
    tab.writer.replace(blocks, true);
    this.touch(tab.id, patch);
    this.focusEditor();
  }

  setLanguage(language: string): void {
    const tab = this.activeTab();
    if (language === 'auto') {
      const found = detectDocument(tab.name, blocksToSource(tab.writer.state().draft.blocks, 'lf'));
      this.updateTab(tab.id, (now) => ({
        ...now,
        mode: found.mode === 'rich' ? now.mode : found.mode,
        language: found.language,
        languageAuto: true,
        markdownView:
          found.language === 'markdown' ? this.store.state().preferences.markdownView : 'edit',
      }));
      return;
    }
    this.updateTab(tab.id, (now) => ({
      ...now,
      mode: language === 'plaintext' ? 'plain' : 'code',
      format: language === 'markdown' ? 'md' : language === 'plaintext' ? 'txt' : 'code',
      language,
      languageAuto: false,
      markdownView: language === 'markdown' ? this.store.state().preferences.markdownView : 'edit',
    }));
  }

  setIndent(next: IndentConfig, convertExisting = false): void {
    const tab = this.activeTab();
    if (convertExisting && tab.mode !== 'rich') {
      tab.writer.act((draft) => reindentDocument(draft, tab.indent.width, next));
    }
    this.updateTab(tab.id, (now) => ({ ...now, indent: next }));
    this.prefer({ indent: next });
  }

  setEol(eol: LineEnding): void {
    const tab = this.activeTab();
    if (tab.eol !== eol) this.touch(tab.id, { eol });
  }

  setMarkdownView(markdownView: MarkdownView): void {
    this.updateTab(this.activeTab().id, (tab) => ({ ...tab, markdownView }));
    this.prefer({ markdownView });
  }

  zoom(by: -1 | 0 | 1): void {
    const { zoom } = this.store.state();
    const next =
      by > 0
        ? ZOOMS.find((step) => step > zoom + 0.01)
        : ZOOMS.findLast((step) => step < zoom - 0.01);
    this.set({ zoom: by === 0 ? 1 : (next ?? zoom) });
  }

  goToLine(line: number): void {
    const { blocks } = this.activeTab().writer.state().draft;
    const target = blocks[Math.max(0, Math.min(blocks.length - 1, line - 1))];
    if (target) this.jumpToBlock(target.id);
  }

  jumpToBlock(block: string): void {
    this.activeTab().writer.choose(caret({ block, at: 0 }));
    this.focusEditor();
  }
}
