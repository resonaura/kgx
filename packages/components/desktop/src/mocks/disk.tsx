/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createMemoryFileSystem, type FileItem, type FileSystemAdapter } from '@kgx/ui';
import { AppIcon } from '@kgx/shell';
import { PROGRAMS } from '../programs/catalogue.js';
import { useApps } from '../view/context.js';

const WHEN = Date.UTC(2026, 11, 20, 18, 30);
const text = (place: string, name: string, days: number): FileItem => ({
  id: `${place}/${name}`,
  name,
  kind: 'Text document',
  size: 12_000 + days * 900,
  modified: WHEN - days * 86_400_000,
});
const folder = (place: string, name: string, days: number, names: readonly string[]): FileItem => ({
  id: `${place}/${name}`,
  name,
  modified: WHEN - days * 86_400_000,
  children: names.map((file, index) => text(`${place}/${name}`, file, days + index)),
});

/** The icon of a program as the shell shows it now. */
function ProgramIcon({ id, size }: { readonly id: string; readonly size: number }) {
  const { name, icon } = useApps().of(id);
  return <AppIcon icon={icon} name={name} size={size} />;
}

/** A disk in memory, one for the whole mock system. */
export function createMockFiles(): FileSystemAdapter {
  const places: readonly FileItem[] = [
    {
      id: 'Applications',
      name: 'Applications',
      children: PROGRAMS.map(({ id, name }, index) => ({
        id: `app/${id}`,
        name,
        kind: 'Application',
        size: (index + 3) * 2_400_000,
        modified: WHEN - index * 86_400_000,
        icon: (size: number) => <ProgramIcon id={id} size={size} />,
      })),
    },
    { id: 'Desktop', name: 'Desktop', children: [text('Desktop', 'To Do.txt', 1)] },
    {
      id: 'Documents',
      name: 'Documents',
      children: [
        folder('Documents', 'Garden', 3, ['Plants.txt', 'Spring.txt']),
        folder('Documents', 'Recipes', 9, ['Yuzu Tea.txt', 'Rice.txt', 'Soup.txt']),
        text('Documents', 'Budget 2026.txt', 5),
        text('Documents', 'Letter.txt', 12),
      ],
    },
    { id: 'Downloads', name: 'Downloads', children: [text('Downloads', 'Manual.txt', 2)] },
    {
      id: 'Music',
      name: 'Music',
      children: [folder('Music', 'Live', 30, []), folder('Music', 'Studio', 44, [])],
    },
    { id: 'Pictures', name: 'Pictures', children: [folder('Pictures', 'Holiday', 60, [])] },
    { id: 'Trash', name: 'Trash', children: [] },
  ];
  return createMemoryFileSystem(
    { id: 'volume', name: 'YuzuOS', icon: 'hard-drive', children: places },
    { trashId: 'Trash', pinned: places.map(({ id }) => id) },
  );
}
