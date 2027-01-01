/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { UnifiedPhoto } from '../../sync/index.js';
import type { LibraryBook } from './book.js';
import { kindsOf } from './kinds.js';
import { takenBy } from './rules.js';
import type { Album, Collection, LibraryPhoto, PhotoFacts, PhotoNote } from './types.js';

const stemOf = (name: string): string => name.replace(/\.[^.]+$/, '').toLowerCase();
const uniq = (values: readonly string[]): readonly string[] => [...new Set(values)];

/** All the ids that the copies of a photo have. */
export const idsOf = ({ id, refs }: Pick<UnifiedPhoto, 'id' | 'refs'>): readonly string[] =>
  uniq([id, ...refs.map(({ source, sourceId }) => `${source}:${sourceId}`)]);

function noteOf(photo: UnifiedPhoto, { notes }: LibraryBook): PhotoNote {
  // The one of the copy that is shown counts most.
  return Object.assign(
    {},
    ...idsOf(photo)
      .toReversed()
      .map((id) => notes.get(id) ?? {}),
  );
}

/** What the files are, and what the person said of them, together. */
export function libraryOf(
  photos: readonly UnifiedPhoto[],
  book: LibraryBook,
): readonly LibraryPhoto[] {
  const films = new Set<string>();
  const stills = new Set<string>();
  for (const photo of photos) {
    // CloudKit returns a Live Photo as one asset. A separate movie is a real video.
    if (photo.sources.includes('icloud')) continue;
    (photo.mediaType === 'image' ? stills : films).add(stemOf(photo.filename));
  }
  const isMoving = (name: string): boolean => /\.(mov|mp4)$/i.test(name);
  return photos
    .flatMap((photo): readonly LibraryPhoto[] => {
      const note = noteOf(photo, book);
      if (note.gone) return [];
      const stem = photo.sources.includes('icloud') ? undefined : stemOf(photo.filename);
      // The film of a live photo is a part of it, and no film of its own.
      if (stem && photo.mediaType === 'video' && stills.has(stem) && isMoving(photo.filename))
        return [];
      const facts: PhotoFacts | undefined = idsOf(photo)
        .map((id) => book.facts.get(id))
        .find((one) => one !== undefined);
      const shot = facts?.shot ?? null;
      const known = {
        filename: photo.filename,
        mediaType: photo.mediaType,
        ...(photo.width === undefined ? {} : { width: photo.width }),
        ...(photo.height === undefined ? {} : { height: photo.height }),
        shot,
        moves: stem !== undefined && photo.mediaType === 'image' && films.has(stem),
      };
      return [
        {
          ...photo,
          favorite: note.favorite ?? photo.favorite,
          takenAt: note.takenAt ?? photo.takenAt,
          title: note.title ?? '',
          caption: note.caption ?? '',
          keywords: note.keywords ?? facts?.keywords ?? [],
          people: note.people ?? [],
          shot,
          kinds: kindsOf(known),
          look: facts?.look ?? null,
          hidden: note.hidden !== undefined ? note.hidden === true : photo.hidden === true,
          deletedAt: note.deletedAt ?? null,
          addedAt: note.addedAt ?? photo.takenAt,
          edit: note.edit ?? null,
        },
      ];
    })
    .toSorted((a, b) => a.takenAt - b.takenAt || a.filename.localeCompare(b.filename));
}

const words = (photo: LibraryPhoto): string =>
  [
    photo.title,
    photo.filename,
    photo.caption,
    photo.locationLabel ?? '',
    photo.cameraModel ?? '',
    photo.shot?.lens ?? '',
    ...photo.keywords,
    ...photo.people,
    ...photo.albums,
  ]
    .join('\n')
    .toLowerCase();

export const found = (photos: readonly LibraryPhoto[], query: string): readonly LibraryPhoto[] => {
  const parts = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return photos;
  return photos.filter((photo) => {
    const said = words(photo);
    return parts.every((part) => said.includes(part));
  });
};

/** The photos of one place in the sidebar, the oldest first. */
export function photosIn(
  photos: readonly LibraryPhoto[],
  collection: Collection,
  albums: readonly Album[],
): readonly LibraryPhoto[] {
  if (collection === 'deleted')
    return photos
      .filter(({ deletedAt }) => deletedAt !== null)
      .toSorted((a, b) => (a.deletedAt ?? 0) - (b.deletedAt ?? 0));
  const kept = photos.filter(({ deletedAt }) => deletedAt === null);
  if (collection === 'hidden') return kept.filter(({ hidden }) => hidden);
  const seen = kept.filter(({ hidden }) => !hidden);
  if (collection === 'favorites') return seen.filter(({ favorite }) => favorite);
  if (collection === 'imports') return seen.toSorted((a, b) => a.addedAt - b.addedAt);
  if (collection === 'map') return seen.filter(({ shot }) => shot?.place !== undefined);
  if (collection.startsWith('kind:'))
    return seen.filter(({ kinds }) => [...kinds].some((kind) => `kind:${kind}` === collection));
  if (collection.startsWith('source:'))
    return seen.filter(({ sources }) => sources.some((one) => `source:${one}` === collection));
  if (collection.startsWith('person:'))
    return seen.filter(({ people }) => people.includes(collection.slice(7)));
  if (collection.startsWith('folder:'))
    return seen.filter((photo) => photo.albums.includes(collection.slice(7)));
  if (collection.startsWith('album:')) {
    const album = albums.find(({ id }) => id === collection.slice(6));
    if (!album) return [];
    const { rules } = album;
    if (rules) return seen.filter((photo) => takenBy(photo, rules));
    const byId = new Map(seen.flatMap((photo) => idsOf(photo).map((id) => [id, photo] as const)));
    return [...new Set(album.photos.flatMap((id) => byId.get(id) ?? []))];
  }
  return seen;
}
