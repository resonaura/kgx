/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { encodePng, renderSamplePhotoPng } from '../../src/programs/media/png.js';
import type { MediaBridge, MediaEntry } from '../../src/programs/media/types.js';
import { mediaKindOf } from '../../src/programs/media/types.js';
import { decodePng } from '../../src/programs/media/unpng.js';
import { PhotosSession } from '../../src/programs/photos/index.js';
import { editFrom, editInto } from '../../src/programs/photos/library/edits.js';
import { farFrom, lookOf } from '../../src/programs/photos/library/look.js';
import { memoriesOf, spanOf, tripsOf } from '../../src/programs/photos/library/times.js';
import type { LibraryPhoto } from '../../src/programs/photos/library/types.js';
import { DEFAULT_PHOTO_EDIT } from '../../src/programs/viewer/presets.js';

const DAY = 86_400_000;
const NOON = new Date(2026, 5, 10, 12).getTime();

function diskOf(files: Readonly<Record<string, readonly [Uint8Array, number]>>) {
  const store = new Map(Object.entries(files));
  const entries = (folder: string): readonly MediaEntry[] =>
    [...store].flatMap(([id, [bytes, modified]]) => {
      const cut = id.lastIndexOf('/');
      const name = id.slice(cut + 1);
      return id.startsWith(`${folder}/`)
        ? [
            {
              id,
              name,
              kind: mediaKindOf(name),
              size: bytes.length,
              modified,
              folder: id.slice(0, cut),
            },
          ]
        : [];
    });
  const media: MediaBridge = {
    read: async (id) => {
      const file = store.get(id);
      if (!file) throw new Error('not there');
      return file[0];
    },
    write: async (id, bytes) => void store.set(id, [bytes, Date.now()]),
    remove: async (id) => void store.delete(id),
    folders: () => [{ id: 'Pictures', label: 'Pictures', icon: 'image' }],
    all: async (folder) => entries(folder),
  };
  return { media, store };
}

function memory(text: string | null = null) {
  const store = { text, load: () => store.text, save: (next: string) => void (store.text = next) };
  return store;
}

async function opened(media: MediaBridge, store = memory()) {
  const session = new PhotosSession({ media, store });
  await session.ensureLocalLoaded();
  await vi.waitFor(() => expect(session.state.state().reading).toBeNull());
  return { session, store };
}

const idOf = (session: PhotosSession, name: string): string => {
  const photo = session.state.state().photos.find(({ filename }) => filename === name);
  if (!photo) throw new Error(`no ${name}`);
  return photo.id;
};

const dusk = renderSamplePhotoPng('kyoto-dusk', 120, 80);
const mist = renderSamplePhotoPng('alpine-mist', 120, 80);

/** The same picture at half its size and a little brighter. */
async function smaller(file: Uint8Array): Promise<Uint8Array> {
  const picture = await decodePng(file);
  if (!picture) throw new Error('no picture');
  const [width, height] = [picture.width / 2, picture.height / 2];
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      for (let ch = 0; ch < 4; ch += 1)
        out[(y * width + x) * 4 + ch] = Math.min(
          255,
          (picture.pixels[(y * 2 * picture.width + x * 2) * 4 + ch] ?? 0) + (ch < 3 ? 9 : 0),
        );
  return encodePng(out, width, height);
}

describe('looks of pictures', () => {
  it('are near for the same picture in another size, and far for another one', async () => {
    const look = async (file: Uint8Array): Promise<string> => {
      const picture = await decodePng(file);
      if (!picture) throw new Error('no picture');
      return lookOf(picture, picture.pixels);
    };
    const [one, other, small] = [
      await look(dusk),
      await look(mist),
      await look(await smaller(dusk)),
    ];
    expect(one).toMatch(/^[0-9a-f]{16}$/);
    expect(farFrom(one, small)).toBeLessThanOrEqual(6);
    expect(farFrom(one, other)).toBeGreaterThan(12);
  });
});

describe('the library', () => {
  it('finds what looks the same and merges it into the best one', async () => {
    const { media } = diskOf({
      'Pictures/Dusk.png': [dusk, NOON],
      'Pictures/sent/Dusk small.png': [await smaller(dusk), NOON + DAY],
      'Pictures/Mist.png': [mist, NOON],
    });
    const { session } = await opened(media);
    const { twins, folders, photos } = session.state.state();
    expect(photos).toHaveLength(3);
    expect(folders).toEqual(['sent']);
    expect(twins.map((group) => group.map(({ filename }) => filename))).toEqual([
      ['Dusk.png', 'Dusk small.png'],
    ]);
    session.toggleFavorite(idOf(session, 'Dusk small.png'));
    session.setAlbums(() => [{ id: 'a', name: 'A', photos: [idOf(session, 'Dusk small.png')] }]);
    session.merge(session.state.state().twins[0] ?? []);
    expect(session.state.state().twins).toEqual([]);
    expect(session.photo(idOf(session, 'Dusk.png'))?.favorite).toBe(true);
    session.go('deleted');
    expect(session.shown().map(({ filename }) => filename)).toEqual(['Dusk small.png']);
    session.go('album:a');
    expect(session.shown().map(({ filename }) => filename)).toEqual(['Dusk.png']);
  });

  it('keeps what was done for the next time, also for a file that was moved', async () => {
    const { media, store: files } = diskOf({
      'Pictures/Dusk.png': [dusk, NOON],
      'Pictures/Mist.png': [mist, NOON + DAY],
    });
    const { session, store } = await opened(media);
    const id = idOf(session, 'Dusk.png');
    session.note([id], () => ({ caption: 'At the river', keywords: ['evening'] }));
    session.setEdit([id], {
      ...DEFAULT_PHOTO_EDIT,
      adjustments: { ...DEFAULT_PHOTO_EDIT.adjustments, exposure: 20 },
    });
    session.keep();
    files.set('Pictures/2026/Evening.png', files.get('Pictures/Dusk.png') ?? [dusk, NOON]);
    files.delete('Pictures/Dusk.png');
    const { session: next } = await opened(media, memory(store.text));
    expect(next.photo(idOf(next, 'Evening.png'))).toMatchObject({
      caption: 'At the river',
      keywords: ['evening'],
      edit: { adjustments: { exposure: 20 } },
      width: 120,
    });
    next.set({ query: 'river EVENING' });
    expect(next.shown()).toHaveLength(1);
  });

  it('gives deleted photos back for 30 days, and then puts the file into the Trash', async () => {
    const { media, store: files } = diskOf({
      'Pictures/Dusk.png': [dusk, NOON],
      'Pictures/Mist.png': [mist, NOON],
    });
    const { session, store } = await opened(media);
    const [one, other] = [idOf(session, 'Dusk.png'), idOf(session, 'Mist.png')];
    session.remove([one, other]);
    expect(session.shown()).toEqual([]);
    session.restore([one]);
    expect(session.shown()).toHaveLength(1);
    expect(files.size).toBe(2);
    session.note([other], () => ({ deletedAt: Date.now() - 31 * DAY }));
    session.keep();
    const { session: later } = await opened(media, memory(store.text));
    await vi.waitFor(() => expect([...files.keys()]).toEqual(['Pictures/Dusk.png']));
    expect(later.state.state().photos).toHaveLength(1);
  });

  it('shows hidden photos only after they were unlocked', async () => {
    const { media } = diskOf({ 'Pictures/Dusk.png': [dusk, NOON] });
    const { session } = await opened(media);
    session.hide([idOf(session, 'Dusk.png')], true);
    expect(session.shown()).toEqual([]);
    session.go('hidden');
    expect(session.shown()).toEqual([]);
    session.set({ unlocked: true });
    expect(session.shown()).toHaveLength(1);
    session.go('library');
    session.go('hidden');
    expect(session.shown()).toEqual([]);
  });

  it('fills a smart album by its rules', async () => {
    const { media } = diskOf({
      'Pictures/Screenshot 1.png': [dusk, NOON],
      'Pictures/Mist.png': [mist, NOON + 40 * DAY],
    });
    const { session } = await opened(media);
    const day = spanOf(NOON + 5 * DAY, 'day');
    session.setAlbums(() => [
      {
        id: 's',
        name: 'S',
        photos: [],
        rules: { all: true, of: [{ field: 'date', test: 'after', value: day }] },
      },
      {
        id: 'k',
        name: 'K',
        photos: [],
        rules: { all: false, of: [{ field: 'kind', test: 'is', value: 'screenshot' }] },
      },
    ]);
    session.go('album:s');
    expect(session.shown().map(({ filename }) => filename)).toEqual(['Mist.png']);
    session.go('album:k');
    expect(session.shown().map(({ filename }) => filename)).toEqual(['Screenshot 1.png']);
  });
});

describe('edits that are kept', () => {
  it('come back as they were, with what was taken out of the picture', () => {
    const data = new Uint8Array(300 * 260);
    data.fill(255, 4000, 74_000);
    const edit = {
      ...DEFAULT_PHOTO_EDIT,
      preset: 'noir' as const,
      erased: { width: 300, height: 260, data },
      transform: { ...DEFAULT_PHOTO_EDIT.transform, crop: { x: 0.1, y: 0, width: 0.5, height: 1 } },
    };
    const text = JSON.stringify(editInto(edit));
    expect(text.length).toBeLessThan(2400);
    expect(editFrom(JSON.parse(text))).toEqual(edit);
  });

  it('leave out what is broken', () => {
    expect(editFrom('x')).toBeNull();
    expect(
      editFrom({ preset: 'no such', adjustments: { exposure: 'much' }, markup: [{ id: 1 }, null] }),
    ).toEqual(DEFAULT_PHOTO_EDIT);
  });
});

describe('days', () => {
  const photo = (id: string, takenAt: number, place?: string): LibraryPhoto => ({
    id,
    filename: `${id}.jpg`,
    mediaType: 'image',
    takenAt,
    favorite: false,
    albums: [],
    sources: ['local'],
    refs: [],
    matchReasons: [],
    title: '',
    caption: '',
    keywords: [],
    people: [],
    shot: null,
    kinds: new Set(),
    look: null,
    hidden: false,
    deletedAt: null,
    addedAt: takenAt,
    edit: null,
    ...(place === undefined ? {} : { locationLabel: place }),
  });
  it('far from home make a trip, and those of other years a memory', () => {
    const photos = [
      ...[0, 1, 2, 3].map((day) => photo(`h${day}`, NOON - (60 + day * 9) * DAY, 'Lviv, Ukraine')),
      photo('k1', NOON - 10 * DAY, 'Kyoto, Japan'),
      photo('k2', NOON - 9 * DAY, 'Kyoto, Japan'),
      photo('k3', NOON - 9 * DAY + 5, 'Kyoto, Japan'),
      photo('past', new Date(2024, 5, 10, 9).getTime(), 'Lviv, Ukraine'),
    ].toSorted((a, b) => a.takenAt - b.takenAt);
    expect(tripsOf(photos)).toMatchObject([{ place: 'Kyoto, Japan', photos: [{}, {}, {}] }]);
    const memories = memoriesOf(photos, NOON);
    expect(memories[0]).toMatchObject({ of: 'on-this-day', id: 'on-this-day 2024' });
    expect(memories[1]).toMatchObject({ of: 'trip', place: 'Kyoto, Japan' });
  });
});
