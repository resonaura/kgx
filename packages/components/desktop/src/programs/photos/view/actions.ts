/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MenuEntry } from '@kgx/ui';
import type { useTranslation } from '../../../locale/i18n.js';
import { phrase } from '../../../locale/phrase.js';
import { mimeOf } from '../../media/types.js';
import { dataBytes } from '../../notes/host.js';
import { picturesSource, readPicture } from '../../print/source.js';
import { DEFAULT_PHOTO_EDIT, isPhotoEdited } from '../../viewer/presets.js';
import { quarterTurned } from '../../viewer/markup/turns.js';
import type { Album, LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { bakedUrl } from './picture.js';

type Translate = ReturnType<typeof useTranslation>;

/** A quarter to the left, as one of the edits that can be taken back. */
export function rotate(session: PhotosSession, ids: Iterable<string>): void {
  session.note(ids, ({ edit, mediaType }) => {
    if (mediaType === 'video') return {};
    const now = edit ?? DEFAULT_PHOTO_EDIT;
    const next = quarterTurned(now, -90);
    return { edit: isPhotoEdited(next) ? next : undefined };
  });
}

export function putInto(session: PhotosSession, album: Album, ids: readonly string[]): void {
  session.setAlbums((albums) =>
    albums.map((one) =>
      one.id === album.id ? { ...one, photos: [...new Set([...one.photos, ...ids])] } : one,
    ),
  );
  session.notify(phrase('Added to “{name}”', { name: album.name }));
}

/** A copy with a file of its own, beside the first one. Hidden photos cannot be duplicated out. */
export async function duplicate(
  session: PhotosSession,
  photos: readonly LibraryPhoto[],
): Promise<void> {
  const { media } = session;
  const safe = photos.filter((p) => !p.hidden);
  if (!media?.write || safe.length === 0) return;
  const taken = new Set(session.state.state().photos.map(({ localPath }) => localPath));
  for (const { localPath } of safe) {
    if (localPath === undefined) continue;
    const dot = localPath.lastIndexOf('.');
    const [stem, end] = [localPath.slice(0, dot), localPath.slice(dot)];
    let path = `${stem} copy${end}`;
    for (let number = 2; taken.has(path); number += 1) path = `${stem} copy ${number}${end}`;
    taken.add(path);
    await media.write(path, await media.read(localPath));
  }
  await session.loadLocal();
}

export async function exportOriginals(
  session: PhotosSession,
  photos: readonly LibraryPhoto[],
): Promise<void> {
  for (const photo of photos) {
    if (photo.hidden) continue;
    await session.media?.exportLocal?.(
      photo.filename,
      await session.bytesOf(photo),
      photo.mimeType ?? mimeOf(photo.filename),
    );
  }
}

/** All that can be done with the photos that are chosen. */
export function photoMenu(
  session: PhotosSession,
  photos: readonly LibraryPhoto[],
  t: Translate,
): readonly MenuEntry[] {
  const { collection, albums, copied } = session.state.state();
  const ids = photos.map(({ id }) => id);
  const [first] = photos;
  const none = photos.length === 0;
  if (collection === 'deleted')
    return [
      { label: t('Recover'), disabled: none, onSelect: () => session.restore(ids) },
      {
        label: t('Delete Permanently…'),
        disabled: none,
        onSelect: () => session.set({ erasing: ids }),
      },
    ];
  const album = albums.find(({ id }) => collection === `album:${id}`);
  const loved = !none && photos.every(({ favorite }) => favorite);
  const pictures = photos.filter(({ mediaType }) => mediaType === 'image');
  const isHidden = collection === 'hidden' || photos.some(({ hidden }) => hidden);
  return [
    {
      label: t('Open'),
      disabled: photos.length !== 1,
      onSelect: () => session.open(first?.id ?? null),
    },
    ...(!isHidden
      ? [
          {
            label: t('Slideshow'),
            disabled: none,
            onSelect: () => session.set({ slideshow: ids }),
          },
        ]
      : []),
    'separator',
    {
      label: loved ? t('Remove from Favorites') : t('Add to Favorites'),
      disabled: none,
      onSelect: () => session.toggleFavorite(...ids),
    },
    {
      label: t('Rotate Left'),
      disabled: pictures.length === 0,
      onSelect: () => rotate(session, ids),
    },
    {
      label: t('Copy Edits'),
      disabled: photos.length !== 1 || !first?.edit,
      onSelect: () => session.set({ copied: first?.edit ?? null }),
    },
    {
      label: t('Paste Edits'),
      disabled: !copied || pictures.length === 0,
      onSelect: () => session.pasteEdit(pictures),
    },
    {
      label: t('Revert to Original'),
      disabled: !photos.some(({ edit }) => edit !== null),
      onSelect: () => session.setEdit(ids, null),
    },
    ...(!isHidden
      ? [
          'separator' as const,
          {
            label: t('Add to Album'),
            disabled: none,
            submenu: [
              {
                label: t('New Album…'),
                onSelect: () => session.set({ albumSheet: { id: null, smart: false } }),
              },
              ...albums
                .filter(({ rules }) => rules === undefined)
                .map((one) => ({ label: one.name, onSelect: () => putInto(session, one, ids) })),
            ],
          },
          ...(album && album.rules === undefined
            ? [
                {
                  label: t('Remove from Album'),
                  disabled: none,
                  onSelect: () => session.takeOut(album.id, ids),
                },
              ]
            : []),
          {
            label: t('Duplicate'),
            disabled: !photos.some(({ localPath }) => localPath !== undefined),
            onSelect: () => void duplicate(session, photos),
          },
          {
            label: t('Export Unmodified Original'),
            disabled: none || !session.media?.exportLocal,
            onSelect: () => void exportOriginals(session, photos),
          },
          ...(first && photos.length === 1 && session.canOpenInViewer(first)
            ? [{ label: t('Open in Viewer'), onSelect: () => session.openInViewer(first) }]
            : []),
        ]
      : []),
    'separator',
    {
      label: collection === 'hidden' ? t('Unhide') : t('Hide'),
      disabled: none,
      onSelect: () => session.hide(ids, collection !== 'hidden'),
    },
    { label: t('Delete'), disabled: none, onSelect: () => session.remove(ids) },
  ];
}

/** Gives the photos to another program, as they look now, or keeps them as files where it cannot. */
export async function sharePhotos(
  session: PhotosSession,
  photos: readonly LibraryPhoto[],
): Promise<void> {
  for (const photo of photos) {
    if (photo.hidden) continue;
    if (photo.mediaType === 'video' || !photo.edit) {
      await exportOriginals(session, [photo]);
      continue;
    }
    const url = await bakedUrl(session, photo, photo.edit, Number.POSITIVE_INFINITY);
    const bytes = dataBytes(url);
    const name = photo.filename.replace(/\.[^.]*$/, '');
    await session.media?.exportLocal?.(`${name}.png`, bytes, 'image/png');
  }
}

/** The photos with their changes, each on a page of its own. */
export function printPhotos(session: PhotosSession, photos: readonly LibraryPhoto[]): void {
  const pictures = photos.filter(({ mediaType, hidden }) => mediaType === 'image' && !hidden);
  const [first] = pictures;
  if (!first) return;
  session.media?.print?.(
    picturesSource(
      pictures.map((photo) => async () => {
        const { filename, edit } = photo;
        if (!edit) return readPicture(await session.bytesOf(photo), filename);
        const url = await bakedUrl(session, photo, edit, Number.POSITIVE_INFINITY);
        return readPicture(dataBytes(url), 'photo.png');
      }),
      first.filename,
    ),
  );
}
