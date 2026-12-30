/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../core/ports.js';

export type ClipboardItemKind = 'text' | 'files' | 'image';

/** One recorded entry in the persistent system clipboard history. */
export interface ClipboardHistoryEntry {
  readonly id: string;
  readonly kind: ClipboardItemKind;
  readonly createdAt: number;
  readonly preview: string;
  readonly text?: string;
  readonly files?: readonly string[];
  readonly imageDataUrl?: string;
  readonly sourceApp?: string;
  readonly pinned: boolean;
}

/** Input recorded when a new clipboard selection is observed. */
export interface ClipboardRecordInput {
  readonly kind: ClipboardItemKind;
  readonly text?: string;
  readonly files?: readonly string[];
  readonly imageDataUrl?: string;
  readonly sourceApp?: string;
  readonly createdAt?: number;
}

export interface ClipboardHistoryState {
  readonly entries: readonly ClipboardHistoryEntry[];
}

/** System Clipboard History port backing `⇧⌘V` picker and cross-app clipboard persistence. */
export interface ClipboardPort extends Port<ClipboardHistoryState> {
  readonly record: (input: ClipboardRecordInput) => void;
  readonly paste: (id: string) => void;
  readonly togglePin: (id: string) => void;
  readonly remove: (id: string) => void;
  readonly clear: (keepPinned?: boolean) => void;
}
