/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { keywordsOf } from '../../media/keywords.js';
import { shotOf } from '../../media/shot.js';
import { mediaKindOf, mimeOf, type MediaBridge, type MediaEntry } from '../../media/types.js';
import type { PhotoRecord } from '../../sync/index.js';
import { decodeImageBytes } from '../../viewer/decode.js';
import { lookOf } from './look.js';
import type { PhotoFacts } from './types.js';

/** Enough to compare pictures by, and quick to make. */
const SMALL = 96;
/** What is larger than this is no photo, and would fill the memory. */
const LARGEST = 192 * 1024 * 1024;

export const localId = (path: string): string => `local:${path}`;
export const stampOf = ({ size = 0, modified = 0 }: MediaEntry): string => `${size}:${modified}`;

/** The folders that hold photos and films, and the ones inside them. */
export async function localEntries(media: MediaBridge): Promise<readonly MediaEntry[]> {
  const folders = (media.folders?.() ?? []).filter(({ label }) => /pictures|videos/i.test(label));
  const lists = await Promise.all(
    folders.map(async ({ id }) => {
      try {
        return (await (media.all ?? media.list)?.(id)) ?? [];
      } catch {
        // A folder that is not there has no photos.
        return [];
      }
    }),
  );
  return lists.flat().filter(({ name }) => /^(image|video)$/.test(mediaKindOf(name)));
}

/** The name of the folder that it lies in, unless that is where all photos lie. */
export function folderOf(entry: MediaEntry, media: MediaBridge): string | null {
  const { folder } = entry;
  if (!folder || media.folders?.().some(({ id }) => id === folder)) return null;
  return folder.slice(folder.lastIndexOf('/') + 1);
}

/** `2026-12-29T18:40:00` by the clock of the person, as the camera meant it. */
function takenOf(facts: PhotoFacts | undefined): number | undefined {
  const at = facts?.shot?.taken ? new Date(facts.shot.taken).getTime() : Number.NaN;
  return Number.isFinite(at) ? at : undefined;
}

export function recordOf(
  entry: MediaEntry,
  facts: PhotoFacts | undefined,
  folder: string | null,
): PhotoRecord {
  const { shot, width, height } = facts ?? {};
  return {
    id: localId(entry.id),
    source: 'local',
    sourceId: entry.id,
    filename: entry.name,
    mimeType: mimeOf(entry.name),
    mediaType: mediaKindOf(entry.name) === 'video' ? 'video' : 'image',
    takenAt: takenOf(facts) ?? entry.modified ?? 0,
    favorite: false,
    albums: folder === null ? [] : [folder],
    localPath: entry.id,
    ...(entry.size === undefined ? {} : { fileSize: entry.size }),
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    ...(shot?.make ? { cameraMake: shot.make } : {}),
    ...(shot?.model ? { cameraModel: shot.model } : {}),
  };
}

/** Reads what a file says of its picture, and how the picture looks. */
export async function readFacts(entry: MediaEntry, media: MediaBridge): Promise<PhotoFacts> {
  const stamp = stampOf(entry);
  if (mediaKindOf(entry.name) !== 'image' || (entry.size ?? 0) > LARGEST) return { stamp };
  const bytes = await media.read(entry.id);
  const shot = shotOf(bytes);
  const keywords = keywordsOf(bytes);
  const told = { stamp, ...(shot ? { shot } : {}), ...(keywords.length > 0 ? { keywords } : {}) };
  try {
    const small = await decodeImageBytes(bytes, entry.name, SMALL);
    const { width, height } = small.whole ?? small;
    return { ...told, width, height, look: lookOf(small, small.pixels) };
  } catch {
    // A format that cannot be shown here still has its place in the library.
    return told;
  }
}
