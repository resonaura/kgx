/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileSidebarSection, FileTag } from '@kgx/ui';
import type { Volume } from '../../core/ports.js';
import type { FilesWishes } from './session.js';

const EJECT = {
  width: 24,
  height: 24,
  body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 5 5 14h14ZM5 19h14"/>',
} as const;
/** A disk that is not open has no path to go by. */
export const CLOSED = 'volume:';

/** Folders that are let go here stay at the side. */
export const KEEP = 'keep';

/** The places at the side as the person wants them, with the disks and the tags there are. */
export function sectionsOf(
  places: readonly FileSidebarSection[],
  { without, own }: Pick<FilesWishes, 'without' | 'own'>,
  volumes: readonly Volume[],
  tags: readonly FileTag[],
  eject: { readonly label: (volume: Volume) => string; readonly act: (volume: Volume) => void },
): readonly FileSidebarSection[] {
  const disks = volumes.map((volume) => ({
    id: volume.path ?? CLOSED + volume.id,
    label: volume.name,
    icon: volume.kind === 'network' ? ('globe' as const) : ('hard-drive' as const),
    ...(volume.ejectable && volume.path !== undefined
      ? {
          action: {
            label: eject.label(volume),
            icon: EJECT,
            onActivate: () => eject.act(volume),
          },
        }
      : {}),
  }));
  const fixed = new Set(places.flatMap(({ items }) => items.map(({ id }) => id)));
  const kept = own
    .filter((id) => !fixed.has(id))
    .map((id) => ({ id, label: id.split('/').at(-1) || id, icon: 'folder' as const }));
  const shown = places.map((section, index) => ({
    ...section,
    ...(index === 0 ? { drop: { id: KEEP, label: 'Drop to Add to Sidebar' } } : {}),
    items: [
      ...section.items.filter(({ id }) => id === '/' && !without.includes(id)),
      ...(index === places.length - 1 ? disks : []),
      ...section.items.filter(({ id }) => id !== '/' && !without.includes(id)),
      ...(index === 0 ? kept : []),
    ],
  }));
  return [
    ...shown.filter(({ items }) => items.length > 0),
    ...(tags.length > 0
      ? [
          {
            title: 'Tags',
            items: tags.map(({ name, color }) => ({ id: `tag:${name}`, label: name, color })),
          },
        ]
      : []),
  ];
}

/** The folders that every person has. The system names them, so they have a name in every language. */
const KNOWN: ReadonlySet<string> = new Set([
  'Applications',
  'Desktop',
  'Documents',
  'Downloads',
  'Home',
  'Music',
  'Nearby',
  'Pictures',
  'Recents',
  'Trash',
  'Videos',
]);

export const localizePlaces = (
  sections: readonly FileSidebarSection[],
  localize: (value: string) => string,
): readonly FileSidebarSection[] =>
  sections.map((section) => ({
    ...section,
    ...(section.title === undefined ? {} : { title: localize(section.title) }),
    items: section.items.map((item) =>
      KNOWN.has(item.label) ? { ...item, label: localize(item.label) } : item,
    ),
    ...(section.drop ? { drop: { ...section.drop, label: localize(section.drop.label) } } : {}),
  }));

export const PLACES: readonly FileSidebarSection[] = [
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
