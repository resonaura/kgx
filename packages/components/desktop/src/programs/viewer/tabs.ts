/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MediaEntry } from '../media/types.js';
import type { ViewerHistory } from './edits.js';
import { ViewerReader } from './select/reader.js';
import { INITIAL_VIEWER_STATE, type ViewerState } from './session-state.js';

interface Parked {
  readonly state: ViewerState;
  readonly history: ViewerHistory;
  readonly original: Uint8Array | null;
}

/** What belongs to the window and stays when another tab is shown. */
const windowOf = (state: ViewerState): Partial<ViewerState> => ({
  tab: state.tab,
  tabs: state.tabs,
  notice: state.notice,
  sidebar: state.sidebar,
  sidebarMode: state.sidebarMode,
  inspector: state.inspector,
  inspectorTab: state.inspectorTab,
  markupOpen: state.markupOpen,
  markupStyle: state.markupStyle,
  textMark: state.textMark,
  markColor: state.markColor,
  signatures: state.signatures,
  activeSignatureId: state.activeSignatureId,
  muted: state.muted,
  volume: state.volume,
  loop: state.loop,
  rate: state.rate,
  revision: state.revision,
});

/**
 * Several documents in one window. The one that is shown is the state of the session; the others are
 * put aside whole, with their changes and the way back from them.
 */
export abstract class ViewerTabs extends ViewerReader {
  /** Raised to leave behind what is still being read. */
  protected loadToken = 0;
  /** The document as it was read. A photo is saved from it, and not from what the screen shows. */
  protected original: Uint8Array | null = null;
  protected saving: Promise<boolean> | null = null;
  private readonly aside = new Map<number, Parked>();
  private last = INITIAL_VIEWER_STATE.tab;

  protected abstract load(
    entry: MediaEntry,
    siblings: readonly MediaEntry[],
    folder: string,
  ): Promise<void>;
  abstract whenKept(go: () => void | Promise<void>): Promise<void>;
  protected abstract keepShown(): Promise<void>;

  /** Puts the tab that is shown aside. */
  private park(): void {
    const state = this.state();
    this.loadToken += 1;
    this.aside.set(state.tab, {
      state: { ...state, playing: false, leaving: false, exportSheet: null },
      history: this.takeHistory(),
      original: this.original,
    });
    this.set({
      tabs: state.tabs.map((one) =>
        one.id === state.tab ? { ...one, name: state.activeId === null ? '' : state.name } : one,
      ),
    });
  }

  private async show(id: number): Promise<void> {
    const parked = this.aside.get(id);
    if (!parked) return;
    this.aside.delete(id);
    this.original = parked.original;
    this.set({ ...parked.state, ...windowOf(this.state()), tab: id });
    this.giveHistory(parked.history);
    // It was put aside before it had been read.
    const { loading, activeId, name, kind, siblings, folder } = parked.state;
    if (loading && activeId !== null)
      await this.load({ id: activeId, name, kind }, siblings, folder);
  }

  /** A tab where one of the files beside this one can be chosen. */
  async newTab(): Promise<void> {
    await this.saving;
    this.park();
    const now = this.state();
    const id = ++this.last;
    const { siblings, folder } = now;
    this.original = null;
    this.set({
      ...INITIAL_VIEWER_STATE,
      ...windowOf(now),
      siblings,
      folder,
      contactSheet: true,
      tab: id,
      tabs: [...now.tabs, { id, name: '' }],
    });
  }

  async chooseTab(id: number): Promise<void> {
    if (id === this.state().tab || !this.aside.has(id)) return;
    await this.saving;
    this.park();
    await this.show(id);
  }

  /** The next tab, or the one before it, round and round. */
  async stepTab(by: -1 | 1): Promise<void> {
    const { tab, tabs } = this.state();
    const at = tabs.findIndex((one) => one.id === tab);
    const next = tabs[(at + by + tabs.length) % tabs.length];
    if (next) await this.chooseTab(next.id);
  }

  async closeTab(id = this.state().tab): Promise<void> {
    if (this.state().tabs.length < 2) return;
    await this.chooseTab(id);
    await this.whenKept(async () => {
      const { tabs } = this.state();
      const at = tabs.findIndex((one) => one.id === id);
      const next = tabs[at + 1] ?? tabs[at - 1];
      if (!next) return;
      this.loadToken += 1;
      this.set({ tabs: tabs.filter((one) => one.id !== id) });
      await this.show(next.id);
    });
  }

  /** Shows a file that is open in another tab already, and tells whether it is. */
  protected async found(fileId: string): Promise<boolean> {
    for (const [id, { state }] of this.aside)
      if (state.activeId === fileId) {
        await this.chooseTab(id);
        return true;
      }
    return false;
  }

  /** Asks about the changes in every tab before all of them go. */
  async whenAllKept(go: () => void | Promise<void>): Promise<void> {
    await this.whenKept(async () => {
      const changed = [...this.aside].find(([, { state }]) => state.dirty);
      if (!changed) return go();
      await this.chooseTab(changed[0]);
      await this.whenAllKept(go);
    });
  }

  /** The program ends and cannot ask: changes go to copies, and the documents stay as they were. */
  async keep(): Promise<void> {
    await this.keepShown();
    const changed = [...this.aside].filter(([, { state }]) => state.dirty);
    for (const [id] of changed) {
      await this.chooseTab(id);
      await this.keepShown();
    }
  }
}
