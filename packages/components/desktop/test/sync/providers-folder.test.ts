/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../../src/mocks/system.js';
import type { DiskEntry, EditorDisk } from '../../src/programs/editor/host.js';
import {
  NotesFolderSync,
  openNotes,
  parseMarkdownNoteFile,
  serializeNoteMarkdownFile,
} from '../../src/programs/notes/index.js';
import { textBlock } from '../../src/programs/notes/text/types.js';
import {
  ICloudPhotosClient,
  ImmichClient,
  ObsidianVaultClient,
  ResoMdClient,
  bytesToBase64,
  deduplicatePhotos,
  type PhotoRecord,
} from '../../src/programs/sync/index.js';

const enc = new TextEncoder();
const dec = new TextDecoder();

function createMemoryDisk(initial: Record<string, string> = {}): {
  readonly disk: EditorDisk;
  readonly files: Map<string, Uint8Array>;
  readonly triggerWatch: (folder: string) => void;
} {
  const files = new Map<string, Uint8Array>();
  for (const [k, v] of Object.entries(initial)) files.set(k, enc.encode(v));
  const watchers = new Map<string, Set<() => void>>();

  const disk: EditorDisk = {
    places: [
      { id: 'notes', label: 'Notes', path: '/home/yuzu/Notes', icon: 'file' },
      { id: 'home', label: 'Home', path: '/home/yuzu', icon: 'home' },
    ],
    list: async (folder) => {
      const prefix = folder.replace(/\/+$/, '') + '/';
      const entries = new Map<string, DiskEntry>();
      for (const path of files.keys()) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length);
        const slash = rest.indexOf('/');
        if (slash < 0) {
          entries.set(path, {
            path,
            name: rest,
            kind: 'file',
            size: files.get(path)?.length ?? 0,
            modified: 1_700_000_000_000,
          });
        } else {
          const dirName = rest.slice(0, slash);
          const dirPath = `${prefix}${dirName}`;
          if (!entries.has(dirPath)) {
            entries.set(dirPath, { path: dirPath, name: dirName, kind: 'folder' });
          }
        }
      }
      return [...entries.values()];
    },
    read: async (path) => {
      const data = files.get(path);
      if (!data) throw new Error(`ENOENT: ${path}`);
      return data;
    },
    exists: async (path) =>
      files.has(path) ||
      [...files.keys()].some((k) => k.startsWith(`${path.replace(/\/+$/, '')}/`)),
    write: async (path, data) => {
      files.set(path, new Uint8Array(data));
    },
    move: async (from, to) => {
      const data = files.get(from);
      if (data) {
        files.set(to, data);
        files.delete(from);
      }
    },
    watch: (path, listener) => {
      const set = watchers.get(path) ?? new Set();
      set.add(listener);
      watchers.set(path, set);
      return () => set.delete(listener);
    },
  };

  return {
    disk,
    files,
    triggerWatch: (folder) => {
      for (const fn of watchers.get(folder) ?? []) fn();
    },
  };
}

describe('Immich, iCloud Photos, and 3-tier cross-provider deduplication', () => {
  it('merges duplicates across Immich & iCloud across checksum, filename+time+dims, and EXIF tiers', () => {
    const t0 = Date.UTC(2026, 6, 15, 14, 30, 0);
    const input: PhotoRecord[] = [
      {
        id: 'immich:a1',
        source: 'immich',
        sourceId: 'a1',
        filename: 'IMG_1001.HEIC',
        mediaType: 'image',
        takenAt: t0,
        width: 4032,
        height: 3024,
        fileSize: 4_200_000,
        checksum: 'abcdef1234567890abcdef1234567890abcdef12',
        favorite: false,
      },
      {
        id: 'icloud:c1',
        source: 'icloud',
        sourceId: 'c1',
        filename: 'IMG_1001.JPG',
        mediaType: 'image',
        takenAt: t0,
        width: 2016,
        height: 1512,
        fileSize: 1_800_000,
        checksum: 'ABCDEF1234567890ABCDEF1234567890ABCDEF12',
        favorite: true,
      },
      {
        id: 'immich:a2',
        source: 'immich',
        sourceId: 'a2',
        filename: 'IMG_4821.HEIC',
        mediaType: 'image',
        takenAt: t0 + 60_000,
        width: 3024,
        height: 4032,
        checksum: 'immich-only-hash',
        favorite: false,
      },
      {
        id: 'icloud:c2',
        source: 'icloud',
        sourceId: 'c2',
        filename: 'IMG_4821 (1).jpg',
        mediaType: 'image',
        takenAt: t0 + 61_500,
        width: 3024,
        height: 4032,
        checksum: 'icloud-transcoded-hash',
        favorite: false,
      },
      {
        id: 'immich:a3',
        source: 'immich',
        sourceId: 'a3',
        filename: 'PXL_EXPORT_01.jpg',
        mediaType: 'image',
        takenAt: t0 + 180_000,
        width: 4000,
        height: 3000,
        cameraMake: 'Apple',
        cameraModel: 'iPhone 16 Pro',
        favorite: false,
      },
      {
        id: 'icloud:c3',
        source: 'icloud',
        sourceId: 'c3',
        filename: '8E2F-RANDOM-UUID.HEIC',
        mediaType: 'image',
        takenAt: t0 + 180_400,
        width: 4000,
        height: 3000,
        cameraMake: 'Apple',
        cameraModel: 'iPhone 16 Pro',
        favorite: true,
      },
      {
        id: 'local:l1',
        source: 'local',
        sourceId: '/home/yuzu/Pictures/Sunset.png',
        filename: 'Sunset.png',
        mediaType: 'image',
        takenAt: t0 + 360_000,
        width: 1920,
        height: 1080,
        favorite: false,
        localPath: '/home/yuzu/Pictures/Sunset.png',
      },
    ];

    const res = deduplicatePhotos(input);
    expect(res.stats.totalInput).toBe(7);
    expect(res.stats.uniqueCount).toBe(4);
    expect(res.stats.duplicatesRemoved).toBe(3);
    expect(res.stats.crossProviderDuplicates).toBe(3);
    expect(res.stats.byReason).toEqual({
      checksum: 1,
      'filename-time-dims': 1,
      'exif-time-dims': 1,
    });

    const tier1 = res.photos.find((p) => p.filename === 'IMG_1001.HEIC');
    expect(tier1?.sources).toEqual(['immich', 'icloud']);
    expect(tier1?.favorite).toBe(true);
    expect(tier1?.width).toBe(4032);
  });

  it('connects to Immich API with x-api-key and parses iCloud CPLAsset + CPLMaster pairs', async () => {
    let seenApiKey = '';
    const immichFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      seenApiKey = new Headers(init?.headers).get('x-api-key') ?? '';
      if (url.endsWith('/api/server/ping')) {
        return new Response(JSON.stringify({ res: 'pong' }), { status: 200 });
      }
      if (url.endsWith('/api/server/about')) {
        return new Response(JSON.stringify({ version: '1.124.0' }), { status: 200 });
      }
      if (url.endsWith('/api/search/metadata')) {
        return new Response(
          JSON.stringify({
            assets: {
              items: [
                {
                  id: 'asset-1',
                  checksum: 'sha1-xyz',
                  originalFileName: 'Beach.HEIC',
                  fileCreatedAt: '2026-07-01T10:00:00Z',
                  type: 'IMAGE',
                  isFavorite: true,
                  exifInfo: { exifImageWidth: 4032, exifImageHeight: 3024, city: 'Kyoto' },
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    };

    const immich = new ImmichClient({
      serverUrl: 'https://immich.local/',
      apiKey: 'secret-immich-key',
      fetchFn: immichFetch,
    });
    expect(await immich.ping()).toEqual({ ok: true, version: '1.124.0' });
    const list = await immich.listAssets();
    expect(seenApiKey).toBe('secret-immich-key');
    expect(list.items[0]?.originalFileName).toBe('Beach.HEIC');

    const icloudFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          records: [
            {
              recordName: 'master-1',
              recordType: 'CPLMaster',
              fields: {
                filenameEnc: { value: bytesToBase64(enc.encode('Beach.HEIC')) },
                itemType: { value: 'public.heic' },
                resOriginalWidth: { value: 4032 },
                resOriginalHeight: { value: 3024 },
                resOriginalRes: {
                  value: {
                    downloadURL: 'https://cvws.icloud-content.com/orig.heic',
                    fileChecksum: 'sha1-xyz',
                    size: 3_100_000,
                  },
                },
              },
            },
            {
              recordName: 'asset-ck-1',
              recordType: 'CPLAsset',
              fields: {
                masterRef: { value: { recordName: 'master-1' } },
                assetDate: { value: Date.UTC(2026, 6, 1, 10, 0, 0) },
                isFavorite: { value: 1 },
                isHidden: { value: 0 },
                isDeleted: { value: 0 },
              },
            },
          ],
        }),
        { status: 200 },
      );

    const icloud = new ICloudPhotosClient(
      {
        accountName: 'user@icloud.com',
        dsid: '1',
        ckDatabaseWsUrl: 'https://p42-ckdatabasews.icloud.com',
        sessionToken: 'tok',
      },
      icloudFetch,
    );
    const ckPhotos = await icloud.listPhotos();
    expect(ckPhotos).toHaveLength(1);
    expect(ckPhotos[0]?.filename).toBe('Beach.HEIC');
    expect(ckPhotos[0]?.checksum).toBe('sha1-xyz');
  });
});

describe('Obsidian Vault, ResoMD Cloud, and shared /Notes folder sync', () => {
  it('scans Obsidian vaults skipping .obsidian/.trash and extracts frontmatter, tags, and wikilinks', async () => {
    const { disk } = createMemoryDisk({
      '/vault/.obsidian/app.json': '{"theme":"moonstone"}',
      '/vault/.trash/Deleted.md': '# Ignore Me',
      '/vault/Projects/YuzuOS.md': `---\ntitle: YuzuOS Roadmap\ntags: [os, graphics]\n---\n# YuzuOS Roadmap\n\nLinked to [[Architecture]] and #wasm.\n`,
    });
    const client = new ObsidianVaultClient(disk, '/vault');
    expect((await client.verifyVault()).ok).toBe(true);
    const notes = await client.listNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]?.title).toBe('YuzuOS Roadmap');
    expect(notes[0]?.folder).toBe('Projects');
    expect(notes[0]?.tags).toEqual(expect.arrayContaining(['os', 'graphics', 'wasm']));
    expect(notes[0]?.wikilinks).toEqual(['Architecture']);
  });

  it('pulls hierarchical folder/document trees from ResoMD /v1/files API', async () => {
    const resoFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer reso-jwt-123');
      if (url.endsWith('/v1/files/tree')) {
        return new Response(
          JSON.stringify([
            {
              id: 'f1',
              name: 'Specs',
              type: 'folder',
              children: [{ id: 'd1', name: 'ScrollSync', type: 'document' }],
            },
          ]),
          { status: 200 },
        );
      }
      if (url.endsWith('/v1/files/document/d1')) {
        return new Response(
          JSON.stringify({
            id: 'd1',
            title: 'ScrollSync Spec',
            content: '# ScrollSync Spec\n\nWorks in WASM!',
            updatedAt: '2026-12-26T10:00:00Z',
          }),
          { status: 200 },
        );
      }
      return new Response('missing', { status: 404 });
    };

    const client = new ResoMdClient({
      serverUrl: 'https://api.resomd.com',
      token: 'reso-jwt-123',
      fetchFn: resoFetch,
    });
    const docs = await client.pullAllDocuments();
    expect(docs).toHaveLength(1);
    expect(docs[0]?.folderName).toBe('Specs');
    expect(docs[0]?.content).toContain('Works in WASM!');
  });

  it('mirrors unlocked Notes to /Notes as .md files and syncs Editor edits back cleanly', async () => {
    const store = openNotes(createMemoryStore(), () => ({
      folders: [{ id: 'notes', name: 'Notes' }],
      notes: [
        {
          id: 'note-1',
          folder: 'notes',
          created: 1,
          edited: 1,
          pinned: true,
          blocks: [textBlock('title', 'Design Ideas'), textBlock('body', 'Initial draft')],
        },
        {
          id: 'note-locked',
          folder: 'notes',
          created: 2,
          edited: 2,
          pinned: false,
          blocks: [textBlock('title', 'Secret Vault')],
          sealed: { salt: 'aa', iv: 'bb', text: 'ciphertext' },
        },
      ],
      files: {},
      preferences: {
        sort: 'edited',
        grouped: true,
        first: 'title',
        sortChecked: true,
        size: 14,
        lightPaper: false,
        gallery: false,
        sidebar: true,
        counts: true,
        maths: true,
      },
    }));

    const { disk, files, triggerWatch } = createMemoryDisk();
    const sync = new NotesFolderSync({ store, disk, root: '/home/yuzu/Notes', debounceMs: 5 });
    await sync.start();

    const mdPath = await sync.pathForNote('note-1');
    expect(mdPath).toBe('/home/yuzu/Notes/Design Ideas.md');
    expect(await sync.pathForNote('note-locked')).toBeNull();
    expect([...files.keys()]).toEqual(['/home/yuzu/Notes/Design Ideas.md']);

    const mirrored = dec.decode(files.get(mdPath!)!);
    expect(mirrored).toContain('id: note-1');
    expect(mirrored).toContain('pinned: true');

    const edited = mirrored.replace('Initial draft', 'Updated directly from Editor!');
    await disk.write(mdPath!, enc.encode(edited));
    triggerWatch('/home/yuzu/Notes');
    await sync.syncFromDisk();

    const updated = store.state().notes.find((n) => n.id === 'note-1');
    const roundTrip = serializeNoteMarkdownFile(updated!, 'Notes', {});
    expect(roundTrip).toContain('Updated directly from Editor!');
    expect(parseMarkdownNoteFile(roundTrip, 'Fallback').id).toBe('note-1');

    sync.dispose();
  });
});
