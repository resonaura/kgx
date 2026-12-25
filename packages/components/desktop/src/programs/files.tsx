/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  FileManager,
  Box,
  KgxIcon,
  type FileEntry,
  type FileSidebarSection,
  type FileSystemAdapter,
} from '@kgx/ui';
import { corners, pct, rgba, type UiStyleSpec } from '@kgx/ir';
import type { ProgramWindow } from './host.js';
import { QuickViewOverlay } from './media/quickview.js';
import { FileThumbnail } from './media/thumbnails.js';
import { fileKindLabel, mediaKindOf, type MediaBridge, type MediaEntry } from './media/types.js';

const PLACES: readonly FileSidebarSection[] = [
  {
    title: 'Favourites',
    items: [
      { id: 'Applications', label: 'Applications', icon: 'app-window' },
      { id: 'Desktop', label: 'Desktop', icon: 'monitor' },
      { id: 'Documents', label: 'Documents', icon: 'file' },
      { id: 'Downloads', label: 'Downloads', icon: 'download' },
      { id: 'Music', label: 'Music', icon: 'music' },
      { id: 'Pictures', label: 'Pictures', icon: 'image' },
      { id: 'Videos', label: 'Videos', icon: 'film' },
    ],
  },
  { title: 'Locations', muted: true, items: [{ id: 'Trash', label: 'Trash', icon: 'trash' }] },
];

const SIDEBAR = 210;

/** Asks for glass behind the sidebar. */
export function useBackdrop({ backdrop, height }: ProgramWindow, width: number): void {
  React.useEffect(() => backdrop?.([{ x: 0, y: 0, width, height }]), [backdrop, width, height]);
}

/** The shell draws the edge of the window. */
export const BARE: UiStyleSpec = {
  corners: corners(0),
  border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
};

/** Attaches live photo, video, PDF, and text thumbnails to file listings without altering adapter storage. */
function withThumbnails(
  disk: FileSystemAdapter,
  media: MediaBridge | undefined,
): FileSystemAdapter {
  if (!media) return disk;
  return {
    ...disk,
    list: async (directoryId, options) => {
      const listing = await disk.list(directoryId, options);
      return {
        path: listing.path,
        entries: listing.entries.map((entry): FileEntry => {
          if (entry.type !== 'file' || entry.icon !== undefined) return entry;
          const kind = mediaKindOf(entry.name);
          if (kind === 'other') return entry;
          return {
            ...entry,
            kind: entry.kind ?? fileKindLabel(entry.name),
            icon: (size: number) => (
              <FileThumbnail id={entry.id} name={entry.name} bridge={media} size={size} />
            ),
          };
        }),
      };
    },
  };
}

/** The file manager of the kit as a program: live thumbnails, Apple Quick View (Space), and Viewer handoff. */
export function FilesApp({
  window,
  disk,
  media,
  places = PLACES,
  first = 'Applications',
}: {
  readonly window: ProgramWindow;
  readonly disk: FileSystemAdapter;
  readonly media?: MediaBridge;
  readonly places?: readonly FileSidebarSection[];
  /** The place it opens at. */
  readonly first?: string;
}): React.ReactElement {
  useBackdrop(window, SIDEBAR);
  const adapted = React.useMemo(() => withThumbnails(disk, media), [disk, media]);
  const [quick, setQuick] = React.useState<{
    readonly entry: FileEntry;
    readonly siblings: readonly FileEntry[];
  } | null>(null);

  const openInViewer = React.useCallback(
    (entry: FileEntry, siblings: readonly FileEntry[]) => {
      if (!media?.openInViewer) return;
      const list: readonly MediaEntry[] = siblings
        .filter((item) => item.type === 'file')
        .map((item) => ({
          id: item.id,
          name: item.name,
          kind: mediaKindOf(item.name),
          size: item.size,
          modified: item.modified,
        }));
      media.openInViewer(entry.id, list);
    },
    [media],
  );

  return (
    <Box style={{ layout: { position: 'relative', width: pct(100), height: pct(100) } }}>
      <FileManager
        fileSystem={adapted}
        locations={places}
        defaultLocation={first}
        defaultMode="icons"
        height={window.height}
        sidebarWidth={SIDEBAR}
        backdrop={window.backdrop !== undefined}
        windowControls={window.controls}
        style={BARE}
        onQuickView={
          media
            ? (entry, siblings) => {
                setQuick((prev) => (prev?.entry.id === entry.id ? null : { entry, siblings }));
              }
            : undefined
        }
        menu={(item) =>
          item && !item.children && media?.openInViewer && mediaKindOf(item.name) !== 'other'
            ? [
                {
                  label: 'Open in Viewer',
                  icon: <KgxIcon name="image" size={14} />,
                  onSelect: () => media.openInViewer?.(item.id),
                },
              ]
            : []
        }
      />
      {quick && media && (
        <QuickViewOverlay
          entry={quick.entry}
          siblings={quick.siblings}
          media={media}
          onSelect={(entry) => setQuick((prev) => (prev ? { ...prev, entry } : null))}
          onClose={() => setQuick(null)}
          onOpenInViewer={media.openInViewer ? openInViewer : undefined}
        />
      )}
    </Box>
  );
}
