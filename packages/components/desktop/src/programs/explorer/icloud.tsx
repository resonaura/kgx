/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  CloudPieIcon,
  type FileItem,
  type FileSidebarSection,
  type FileSystemAdapter,
  type MenuEntry,
} from '@kgx/ui';
import type { Port } from '../../core/ports.js';
import type { Message } from '../../locale/i18n.js';

export interface ICloudSyncState {
  readonly active: boolean;
  readonly progress: number;
}

export type ICloudSyncPort = Port<ICloudSyncState>;

const IDLE_SYNC: ICloudSyncState = { active: false, progress: 0 };
const never = () => () => undefined;

export function useICloudSync(port?: ICloudSyncPort): ICloudSyncState {
  return React.useSyncExternalStore(
    port?.subscribe ?? never,
    port?.state ?? (() => IDLE_SYNC),
    () => IDLE_SYNC,
  );
}

/** Attaches a live macOS-style sync pie chart next to `iCloud Drive` in the Files sidebar while active. */
export function withICloudSyncBadge(
  sections: readonly FileSidebarSection[],
  sync: ICloudSyncState,
): readonly FileSidebarSection[] {
  if (!sync.active) return sections;
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.id === 'icloud:'
        ? { ...item, trailing: <CloudPieIcon progress={sync.progress} size={13} /> }
        : item,
    ),
  }));
}

/** Builds macOS iCloud Drive Download / Keep Downloaded / Remove Download context menu actions. */
export function icloudItemMenu(
  item: FileItem,
  disk: FileSystemAdapter,
  t: (key: Message) => string,
  run: (work: Promise<unknown>) => void,
): readonly MenuEntry[] {
  if (!item.id.startsWith('icloud:') || !disk.execute) return [];
  const exec = disk.execute;
  const invoke = (type: 'download' | 'keepDownloaded' | 'removeDownload'): void => {
    run(exec({ type, id: item.id }, new AbortController().signal));
  };
  const status = item.cloudStatus;
  const entries: MenuEntry[] = [];
  if (status !== 'downloaded' && status !== 'pinned') {
    entries.push({ label: t('Download Now'), onSelect: () => invoke('download') });
  }
  if (status !== 'pinned') {
    entries.push({ label: t('Keep Downloaded'), onSelect: () => invoke('keepDownloaded') });
  }
  if (status === 'downloaded' || status === 'pinned') {
    entries.push({ label: t('Remove Download'), onSelect: () => invoke('removeDownload') });
  }
  return entries;
}
