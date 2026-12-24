/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { FileManager, type FileSidebarSection, type FileSystemAdapter } from '@kgx/ui';
import { corners, rgba, type UiStyleSpec } from '@kgx/ir';
import type { ProgramWindow } from './host.js';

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

/** The file manager of the kit as a program: its own title bar has the buttons of the window. */
export function FilesApp({
  window,
  disk,
  places = PLACES,
  first = 'Applications',
}: {
  readonly window: ProgramWindow;
  readonly disk: FileSystemAdapter;
  readonly places?: readonly FileSidebarSection[];
  /** The place it opens at. */
  readonly first?: string;
}): React.ReactElement {
  useBackdrop(window, SIDEBAR);
  return (
    <FileManager
      fileSystem={disk}
      locations={places}
      defaultLocation={first}
      defaultMode="icons"
      height={window.height}
      sidebarWidth={SIDEBAR}
      backdrop={window.backdrop !== undefined}
      windowControls={window.controls}
      style={BARE}
    />
  );
}
