/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import type { DeskWishes } from '../../system/desk.js';
import type { VolumeDesign } from '@kgx/shell';

import type { FileEntry, FileSystemAdapter } from '@kgx/ui';
import type { MediaBridge } from '../../programs/media/types.js';
export interface DesktopEntry {
  readonly members?: readonly DesktopEntry[];
  readonly entry?: FileEntry;
  readonly id: string;
  readonly name: string;
  readonly kind: 'drive' | 'external' | 'network' | 'folder' | 'file' | 'stack';
  readonly design?: VolumeDesign;
  readonly open: () => Promise<void>;
}

export interface DesktopOperations {
  folder(name: string): Promise<string>;
  copy(ids: readonly string[]): void;
  paste(): Promise<readonly string[]>;
  duplicate(ids: readonly string[]): Promise<readonly string[]>;
  trash(ids: readonly string[]): Promise<void>;
  rename(id: string, name: string): Promise<string>;
}

export interface DesktopItemsPort {
  readonly actions?: DesktopOperations;
  readonly media?: MediaBridge;
  readonly disk?: FileSystemAdapter;
  list(signal: AbortSignal): Promise<readonly DesktopEntry[]>;
  subscribe(changed: () => void): () => void;
}

export function visibleEntries(entries: readonly DesktopEntry[], desk: DeskWishes) {
  return entries.filter((item) => {
    switch (item.kind) {
      case 'drive':
        return desk.showDrives;
      case 'external':
        return desk.showExternal;
      case 'network':
        return desk.showServers;
      default:
        return desk.showFiles && !item.name.startsWith('.');
    }
  });
}
