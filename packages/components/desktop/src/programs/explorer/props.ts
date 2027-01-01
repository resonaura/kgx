/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileEntry, FileItem, FileSystemAdapter, FileSidebarSection } from '@kgx/ui';
import type { VolumesPort } from '../../core/ports.js';
import type { NearbyPort } from '../../nearby/port.js';
import type { ICloudSyncPort } from './icloud.js';
import type { FilesSession } from './session.js';
import type { QuickActions } from './quick.js';
import type { ProgramWindow } from '../host.js';
import type { MediaBridge } from '../media/types.js';

/** Where a tab is; its number stays the same while it goes from folder to folder. */
export interface FilesTab {
  readonly id: number;
  readonly location: string;
}

/** Where an entry is on the disk; a program from the list is where its parts are. */
export const pathOf = (
  disk: FileSystemAdapter,
  item: Pick<FileItem, 'id' | 'kind'>,
): string | undefined => (item.id.startsWith('/') ? item.id : disk.contentsOf?.(item));

/** What a tab is called: the word at the side, or the last part of its path. */
export function titleOf(
  location: string,
  sections: readonly FileSidebarSection[],
  { tagOf }: FileSystemAdapter,
): string {
  const place = sections.flatMap(({ items }) => items).find(({ id }) => id === location);
  return place?.label ?? tagOf?.(location) ?? (location.split('/').at(-1) || location);
}

/** Files are at this point of the page; true where something takes them, as in `FileManager`. */
export type DragOut = (
  paths: readonly string[],
  at: { readonly x: number; readonly y: number } | null,
  dropped: boolean,
) => boolean | 'away';

export interface FilesProps {
  readonly window: ProgramWindow;
  readonly disk: FileSystemAdapter;
  readonly media?: MediaBridge;
  readonly places?: readonly FileSidebarSection[];
  readonly first?: string;
  readonly at?: string;
  readonly chosen?: readonly string[];
  readonly volumes?: VolumesPort;
  readonly icloudSync?: ICloudSyncPort;
  readonly nearby?: NearbyPort;
  readonly session?: FilesSession;
  readonly onTerminal?: (folder: string) => void;
  readonly onCopy?: (text: string) => void;
  readonly onDragOut?: DragOut;
  readonly ownDrag?: (paths: readonly string[]) => boolean;
  readonly onNewWindow?: () => void;
  readonly quick?: QuickActions;
}

// FileItem ancestors are display rows, not filesystem entries.
export function shareEntry(item: FileItem, parentId: string): FileEntry {
  const { ancestors, children, ...metadata } = item;
  const parent = ancestors?.at(-1)?.id ?? parentId;
  return children === undefined
    ? { ...metadata, parentId: parent, type: 'file' }
    : { ...metadata, parentId: parent, type: 'directory' };
}
