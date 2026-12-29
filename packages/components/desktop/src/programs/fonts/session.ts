/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type Value } from '../../core/value.js';
import type { FontsHost } from './types.js';
import { phrase, type Said } from '../../locale/phrase.js';

export type FontsSection =
  'all' | 'user' | 'system' | 'emoji' | 'google' | `category:${string}` | `script:${string}`;

export type FontsLayoutMode = 'grid' | 'list';
export type FontsDetailTab = 'sample' | 'waterfall' | 'repertoire' | 'info';

export interface FontsViewState {
  readonly section: FontsSection;
  readonly query: string;
  readonly layout: FontsLayoutMode;
  readonly selectedId: string | null;
  readonly detailTab: FontsDetailTab;
  readonly specimenSize: number;
  readonly sampleText: string;
  readonly notice: Said | null;
}

const INITIAL_VIEW: FontsViewState = {
  section: 'all',
  query: '',
  layout: 'grid',
  selectedId: null,
  detailTab: 'sample',
  specimenSize: 32,
  sampleText: 'The quick brown fox jumps over the lazy dog. Съешь ещё мягких булок.',
  notice: null,
};

/** View state + actions for the Apple Font Book–style Fonts app. */
export class FontsSession {
  readonly view: Value<FontsViewState>;

  constructor(readonly host: FontsHost) {
    this.view = createValue(INITIAL_VIEW);
  }

  setSection(section: FontsSection): void {
    this.view.set((prev) => ({
      ...prev,
      section,
      selectedId: null,
      notice: null,
    }));
  }

  setQuery(query: string): void {
    this.view.set((prev) => ({ ...prev, query }));
  }

  setLayout(layout: FontsLayoutMode): void {
    this.view.set((prev) => ({ ...prev, layout }));
  }

  select(id: string | null): void {
    this.view.set((prev) => ({ ...prev, selectedId: id, detailTab: 'sample' }));
  }

  setDetailTab(detailTab: FontsDetailTab): void {
    this.view.set((prev) => ({ ...prev, detailTab }));
  }

  setSpecimenSize(specimenSize: number): void {
    this.view.set((prev) => ({ ...prev, specimenSize }));
  }

  setSampleText(sampleText: string): void {
    this.view.set((prev) => ({ ...prev, sampleText }));
  }

  notify(notice: Said | null): void {
    this.view.set((prev) => ({ ...prev, notice }));
  }

  async installFromPicker(asEmoji = false): Promise<void> {
    if (!this.host.pickFiles) return;
    try {
      const files = await this.host.pickFiles({ emoji: asEmoji });
      if (files.length === 0) return;
      let lastFamily = '';
      for (const file of files) {
        const record = await this.host.installFile({ ...file, asEmoji });
        lastFamily = record.family;
        if (asEmoji || record.isEmoji) {
          await this.host.setRole('emoji', record.family);
        }
      }
      this.notify(
        asEmoji
          ? phrase('Emoji font “{name}” is installed and active.', { name: lastFamily })
          : files.length === 1
            ? phrase('Installed “{name}”.', { name: lastFamily })
            : phrase('Font files installed: {count}', { count: files.length }),
      );
    } catch (error) {
      this.notify(error instanceof Error ? error.message : String(error));
    }
  }
}
