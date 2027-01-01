/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { applyPins, NotesCursor } from '../../src/programs/notes/library/cursor.js';
import { EMPTY } from '../../src/programs/notes/library/types.js';
import { fetchPhoto, scanPhotos } from '../../src/programs/photos/icloud.js';
import { libraryOf, photosIn } from '../../src/programs/photos/library/photos.js';
import { readBook } from '../../src/programs/photos/library/book.js';
import {
  AppleAccount,
  appleNotes,
  applePhotos,
  deduplicatePhotos,
  type PhotoRecord,
} from '../../src/programs/sync/index.js';

function account() {
  const apple = new AppleAccount({ secure: false, get: async () => null, set: vi.fn() }, vi.fn());
  apple.state.set((state) => ({ ...state, address: 'test@example.org', step: 'in' }));
  vi.spyOn(apple, 'has').mockReturnValue(true);
  return apple;
}

it('fills missing pins on a saved cursor and follows pin-only deltas without fetching bodies', async () => {
  let disk = JSON.stringify({ address: 'owner', syncToken: 'first' });
  const cursor = new NotesCursor({
    load: () => disk,
    save: (value) => {
      disk = value;
    },
  });
  cursor.load('owner');
  const apple = account();
  const pin = (value: number) => ({
    recordName: 'user::id',
    recordType: 'Note_UserSpecific',
    fields: {
      Note: { value: { recordName: 'id' } },
      IsPinned: { value },
    },
  });
  const ask = vi
    .spyOn(apple, 'ask')
    .mockResolvedValueOnce({ zones: [{ records: [], syncToken: 'second' }] })
    .mockResolvedValueOnce({ zones: [{ records: [pin(1)] }] })
    .mockResolvedValueOnce({ zones: [{ records: [pin(0)], syncToken: 'third' }] });
  const pull = () =>
    appleNotes(apple, new Map([['id', 10]]), {
      syncToken: cursor.token ?? '',
      refreshPins: !cursor.pins,
    });
  const loaded = await pull();
  expect(loaded.changed).toEqual([]);
  const note = {
    id: 'local',
    folder: 'notes',
    blocks: [],
    created: 1,
    edited: 10,
    pinned: false,
    source: { key: 'icloud:id', edited: 10 },
  };
  const library = applyPins({ ...EMPTY, notes: [note] }, loaded.pins);
  expect(library.notes[0]).toEqual({ ...note, pinned: true });
  expect(
    applyPins({ ...EMPTY, notes: [{ ...note, edited: 11 }] }, loaded.pins).notes[0]?.pinned,
  ).toBe(false);
  cursor.advance(loaded.nextSyncToken, loaded.folders);
  const delta = await pull();
  expect(applyPins(library, delta.pins).notes[0]).toEqual(note);
  expect(ask).toHaveBeenCalledTimes(3);
  expect(ask.mock.calls.every(([, url]) => url.endsWith('changes/zone'))).toBe(true);
  expect(JSON.parse(disk)).toMatchObject({ syncToken: 'second', pins: true });
});

const record = (id: string): PhotoRecord => ({
  id: 'icloud:' + id,
  source: 'icloud',
  sourceId: id,
  filename: 'IMG_001.JPG',
  takenAt: 10,
  mediaType: 'image',
  favorite: false,
});
const asset = (recordName: string) => ({
  recordName,
  recordType: 'CPLAsset',
  fields: { masterRef: { value: { recordName: 'master' } }, assetDate: { value: 10 } },
});
const master = {
  recordName: 'master',
  recordType: 'CPLMaster',
  fields: { resOriginalRes: { value: { downloadURL: 'https://example.org/new' } } },
};

it('continues past a fully known first page of an incomplete disk snapshot', async () => {
  const apple = account();
  let rows: readonly PhotoRecord[] = Array.from({ length: 100 }, (_, i) => record(String(i)));
  const head = rows.map((row) => asset(row.sourceId));
  const ask = vi
    .spyOn(apple, 'ask')
    .mockResolvedValue({ records: [] })
    .mockResolvedValueOnce({ records: [...head, master], continuationMarker: 'next' })
    .mockResolvedValueOnce({ records: [asset('old'), master] });
  await scanPhotos(
    apple,
    undefined,
    false,
    () => rows,
    (next) => {
      rows = next;
    },
  );
  expect(rows).toHaveLength(101);
  expect(rows.at(-1)?.sourceId).toBe('old');
  expect(ask.mock.calls[1]?.[2]).toMatchObject({
    query: { filterBy: [{ fieldValue: { value: 100 } }, { fieldValue: { value: 'ASCENDING' } }] },
  });
});

it('resumes with an overlap and processes a short page with a continuation marker', async () => {
  const apple = account();
  const ask = vi
    .spyOn(apple, 'ask')
    .mockResolvedValue({ records: [] })
    .mockResolvedValueOnce({ records: [asset('latest')], continuationMarker: 'next' })
    .mockResolvedValueOnce({ records: [asset('old')] });
  const ids = [];
  for await (const page of applePhotos(apple, { resume: 1000 }))
    ids.push(...page.map((row) => row.sourceId));
  expect(ids).toEqual(['latest', 'old']);
  expect(JSON.stringify(ask.mock.calls[1]?.[2])).toContain('"value":900');
});

it('keeps distinct library assets that share a master or a base filename, respecting Hidden', () => {
  const { photos } = deduplicatePhotos([
    { ...record('a'), checksum: 'shared' },
    { ...record('b'), checksum: 'shared', hidden: true },
    { ...record('movie'), filename: 'IMG_001.MOV', mediaType: 'video' },
  ]);
  const library = libraryOf(photos, readBook(null));
  expect(photosIn(library, 'library', []).map((photo) => photo.id)).toEqual([
    'icloud:a',
    'icloud:movie',
  ]);
  expect(photosIn(library, 'hidden', []).map((photo) => photo.id)).toEqual(['icloud:b']);
});

it('renews expired signed links and refuses to display a newly hidden photo as public', async () => {
  const apple = account();
  const [photo] = deduplicatePhotos([
    { ...record('a'), originalUrl: 'https://example.org/old' },
  ]).photos;
  if (!photo) throw new Error('missing asset');
  vi.spyOn(apple, 'ask')
    .mockResolvedValueOnce({ records: [asset('a')] })
    .mockResolvedValueOnce({ records: [master] })
    .mockResolvedValueOnce({
      records: [{ ...asset('a'), fields: { ...asset('a').fields, isHidden: { value: 1 } } }],
    })
    .mockResolvedValueOnce({ records: [master] });
  const get = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response('ok'))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  expect(await (await fetchPhoto(apple, photo, false, get)).text()).toBe('ok');
  expect(get).toHaveBeenLastCalledWith('https://example.org/new');
  await expect(fetchPhoto(apple, photo, false, get)).rejects.toThrow('403');
  expect(get).toHaveBeenCalledTimes(3);
});
