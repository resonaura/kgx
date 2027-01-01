/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fileTagColors, type FileSidebarSection, type FileTag } from '@kgx/ui';
import type { FsPlaces } from '@kgx/yuzu-host';

/** The programs, which are no files on the disk. */
export const APPLICATIONS = 'Applications';
export const TRASH = 'Trash';
/** The files that were opened lately, wherever they are. */
export const RECENTS = 'Recents';
/** The disks that are reached over a network. */
export const NETWORK = 'Network';
/** Apple iCloud Drive virtual root in Files. */
export const ICLOUD_DRIVE = 'icloud:';
/** `tag:Red` is the place of all that is red. */
export const TAG = 'tag:';

export const TAGS: readonly FileTag[] = [
  ...Object.entries(fileTagColors).map(([name, color]) => ({ name, color })),
  { name: 'Home' },
  { name: 'Work' },
  { name: 'Important' },
];

/** The places at the side that are always there. Disks and tags come from elsewhere. */
export const placesOf = (
  places: FsPlaces,
  options?: { readonly icloud?: boolean },
): readonly FileSidebarSection[] => [
  {
    title: 'Favourites',
    items: [
      { id: RECENTS, label: 'Recents', icon: 'clock' },
      ...(options?.icloud ? [{ id: ICLOUD_DRIVE, label: 'iCloud Drive', icon: 'cloud' as const }] : []),
      { id: APPLICATIONS, label: 'Applications', icon: 'app-window' },
      { id: places.home, label: 'Home', icon: 'home' },
      { id: places.desktop, label: 'Desktop', icon: 'monitor' },
      { id: places.documents, label: 'Documents', icon: 'file' },
      { id: places.downloads, label: 'Downloads', icon: 'download' },
      { id: places.music, label: 'Music', icon: 'music' },
      { id: places.pictures, label: 'Pictures', icon: 'image' },
      { id: places.videos, label: 'Videos', icon: 'film' },
    ],
  },
  {
    title: 'Locations',
    muted: true,
    items: [
      { id: '/', label: 'YuzuOS', icon: 'hard-drive' },
      { id: NETWORK, label: 'Network', icon: 'globe' },
      { id: TRASH, label: 'Trash', icon: 'trash' },
    ],
  },
];
