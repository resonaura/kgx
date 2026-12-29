/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createMemoryFileSystem, type FileItem, type FileSystemAdapter } from '@kgx/ui';
import { AppIcon } from '@kgx/shell';
import { PROGRAMS } from '../programs/catalogue.js';
import { SAMPLE_MEDIA_SPECS, sampleMediaBytes } from '../programs/media/samples.js';
import { invalidateThumbnails } from '../programs/media/thumbnails.js';
import {
  fileKindLabel,
  mediaKindOf,
  type MediaBridge,
  type MediaEntry,
  type MediaFolder,
} from '../programs/media/types.js';
import { useApps } from '../view/context.js';
import { chooseMediaFiles, saveMediaBytes } from './page.js';

const WHEN = Date.UTC(2026, 11, 20, 18, 30);

const SAMPLE_TEXTS: Readonly<Record<string, string>> = {
  'Desktop/To Do.txt': 'Water the yuzu\nCall the framer\nReturn the books\n',
  'Documents/Garden/Plants.txt': 'Yuzu, two pots\nMint\nThyme\n',
  'Documents/Garden/Spring.txt': 'Repot the yuzu in March.\n',
  'Documents/Recipes/Yuzu Tea.txt': 'One yuzu, sliced thinly.\nHoney.\nWater at 80 degrees.\n',
  'Documents/Recipes/Rice.txt': 'One cup of rice, one and a quarter of water.\n',
  'Documents/Recipes/Soup.txt': 'Dashi, tofu, spring onion, a strip of yuzu peel.\n',
  'Documents/Budget 2026.txt': 'Rent 900\nFood 320\nBooks 45\nTrips 210\n',
  'Documents/Letter.txt': 'Dear Hana,\n\nthe tree has its first fruit.\n',
  'Downloads/Manual.txt': 'Hold the button for three seconds.\n',
};

const text = (place: string, name: string, days: number): FileItem => ({
  id: `${place}/${name}`,
  name,
  kind: 'Text document',
  size: SAMPLE_TEXTS[`${place}/${name}`]?.length ?? 12_000 + days * 900,
  modified: WHEN - days * 86_400_000,
});
const folder = (
  place: string,
  name: string,
  days: number,
  children: readonly FileItem[],
): FileItem => ({
  id: `${place}/${name}`,
  name,
  modified: WHEN - days * 86_400_000,
  children,
});

/** The icon of a program as the shell shows it now. */
function ProgramIcon({ id, size }: { readonly id: string; readonly size: number }) {
  const { name, icon } = useApps().of(id);
  return <AppIcon icon={icon} name={name} size={size} />;
}

function sampleItemsIn(folderPath: string): readonly FileItem[] {
  const bytesMap = sampleMediaBytes();
  return SAMPLE_MEDIA_SPECS.filter((spec) => spec.folder === folderPath).map((spec) => ({
    id: spec.path,
    name: spec.name,
    kind: fileKindLabel(spec.name),
    size: bytesMap.get(spec.path)?.byteLength ?? 0,
    modified: WHEN - spec.daysAgo * 86_400_000,
  }));
}

/** A disk in memory, one for the whole mock system, preloaded with sample photos, clips & PDFs. */
export function createMockFiles(onOpen?: {
  readonly app?: (id: string) => void;
  readonly file?: (id: string) => void;
}): FileSystemAdapter {
  const places: readonly FileItem[] = [
    {
      id: 'Applications',
      name: 'Applications',
      children: PROGRAMS.map(({ id, name }, index) => ({
        id: `app/${id}`,
        name,
        kind: 'Application',
        info: { Version: '1.0' },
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
        folder('Documents', 'Garden', 3, [
          text('Documents/Garden', 'Plants.txt', 3),
          text('Documents/Garden', 'Spring.txt', 4),
        ]),
        folder('Documents', 'Recipes', 9, [
          text('Documents/Recipes', 'Yuzu Tea.txt', 9),
          text('Documents/Recipes', 'Rice.txt', 10),
          text('Documents/Recipes', 'Soup.txt', 11),
        ]),
        ...sampleItemsIn('Documents'),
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
    {
      id: 'Pictures',
      name: 'Pictures',
      children: [
        folder('Pictures', 'Holiday', 60, sampleItemsIn('Pictures/Holiday')),
        ...sampleItemsIn('Pictures'),
      ],
    },
    {
      id: 'Videos',
      name: 'Videos',
      children: sampleItemsIn('Videos'),
    },
    { id: 'Trash', name: 'Trash', children: [] },
  ];
  const base = createMemoryFileSystem(
    { id: 'volume', name: 'YuzuOS', icon: 'hard-drive', children: places },
    { trashId: 'Trash', pinned: places.map(({ id }) => id) },
  );
  if (!onOpen) return base;
  return {
    ...base,
    open: async (entry) => {
      if (entry.id.startsWith('app/')) {
        onOpen.app?.(entry.id.slice('app/'.length));
      } else if (entry.type === 'file' && !entry.inTrash) {
        onOpen.file?.(entry.id);
      }
    },
  };
}

const MOCK_FOLDERS: readonly MediaFolder[] = [
  { id: 'Pictures', label: 'Pictures', icon: 'image' },
  { id: 'Pictures/Holiday', label: 'Holiday', icon: 'folder' },
  { id: 'Videos', label: 'Videos', icon: 'film' },
  { id: 'Documents', label: 'Documents', icon: 'file' },
];

/** In-memory media bridge backing standalone MockDesktop thumbnails, Quick View, and Viewer edits. */
export function createMockMediaBridge(): MediaBridge {
  const store = new Map<string, Uint8Array>();
  for (const [path, bytes] of sampleMediaBytes()) store.set(path, bytes);
  const enc = new TextEncoder();
  for (const [path, body] of Object.entries(SAMPLE_TEXTS)) store.set(path, enc.encode(body));
  const written = new Map(
    SAMPLE_MEDIA_SPECS.map(({ path, daysAgo }) => [path, WHEN - daysAgo * 86_400_000]),
  );
  const entries = (folder: string, deep: boolean): readonly MediaEntry[] =>
    [...store]
      .flatMap(([id, bytes]): readonly MediaEntry[] => {
        const inside = id.lastIndexOf('/');
        const own = id.slice(0, inside);
        if (own !== folder && !(deep && own.startsWith(`${folder}/`))) return [];
        const name = id.slice(inside + 1);
        const modified = written.get(id) ?? WHEN;
        return [
          { id, name, kind: mediaKindOf(name), size: bytes.byteLength, modified, folder: own },
        ];
      })
      .toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  return {
    read: async (id) => {
      const bytes = store.get(id);
      if (!bytes) throw new Error(`File not found: ${id}`);
      return bytes;
    },
    write: async (id, bytes) => {
      store.set(id, bytes.slice());
      written.set(id, Date.now());
      invalidateThumbnails(id);
    },
    folders: () => MOCK_FOLDERS,
    list: async (folder = 'Pictures') => entries(folder, false),
    all: async (folder) => entries(folder, true),
    remove: async (id) => {
      store.delete(id);
      invalidateThumbnails(id);
    },
    importLocal: chooseMediaFiles,
    exportLocal: saveMediaBytes,
  };
}
