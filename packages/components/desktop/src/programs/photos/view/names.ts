/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '../../../locale/state.js';
import { formatMoment } from '../../../locale/system.js';
import type { Message } from '../../../locale/i18n.js';
import type { Tell } from '../../../locale/phrase.js';
import type { Memory, PhotoGroup, Span } from '../library/times.js';
import type { Collection, LibraryPhoto, PhotoKind } from '../library/types.js';
import type { PhotosViewState } from '../session.js';

export const KIND_NAMES: Readonly<Record<PhotoKind, Message>> = {
  video: 'Videos',
  selfie: 'Selfies',
  live: 'Live Photos',
  portrait: 'Portraits',
  panorama: 'Panoramas',
  screenshot: 'Screenshots',
  recording: 'Screen Recordings',
};

const NAMES: Readonly<Partial<Record<Collection, Message>>> = {
  library: 'Library',
  days: 'Days',
  memories: 'Memories',
  trips: 'Trips',
  people: 'People & Pets',
  featured: 'Featured Photos',
  favorites: 'Favorites',
  imports: 'Imports',
  duplicates: 'Duplicates',
  hidden: 'Hidden',
  deleted: 'Recently Deleted',
  map: 'Map',
  'source:local': 'On This Computer',
};

/** `29 December 2026`, `December 2026` or `2026`, as the person writes it. */
export const spanName = (system: TimeLocale, at: number, span: Span): string =>
  span === 'year'
    ? String(new Date(at).getFullYear())
    : formatMoment(system, at, {
        ...(span === 'day' ? { day: 'numeric' as const } : {}),
        month: 'long',
        year: 'numeric',
      });

export const groupName = (
  system: TimeLocale,
  group: PhotoGroup,
  span: Span,
): readonly [name: string, more: string] =>
  group.place === null
    ? [spanName(system, group.at, span), '']
    : [group.place, spanName(system, group.at, span)];

export function memoryName(
  memory: Memory,
  system: TimeLocale,
  t: Tell,
): readonly [name: string, more: string] {
  const { of, at, place } = memory;
  switch (of) {
    case 'on-this-day':
      return [t('On This Day'), spanName(system, at, 'year')];
    case 'trip':
      return [place ?? t('Trip'), spanName(system, at, 'month')];
    case 'person':
      return [memory.name ?? '', t('Over the Years')];
    case 'day':
      return [place ?? spanName(system, at, 'day'), place ? spanName(system, at, 'day') : ''];
    case 'month':
      return [spanName(system, at, 'month'), place ?? ''];
    case 'year':
      return [t('The Best of {year}', { year: spanName(system, at, 'year') }), ''];
  }
}

export function collectionName(
  { collection, albums }: PhotosViewState,
  memories: readonly Memory[],
  system: TimeLocale,
  t: Tell,
): string {
  const known = NAMES[collection];
  if (known !== undefined) return t(known);
  const cut = collection.indexOf(':');
  const [kind, id] = [collection.slice(0, cut), collection.slice(cut + 1)];
  if (kind === 'kind') {
    const name = Object.entries(KIND_NAMES).find(([one]) => one === id)?.[1];
    return name === undefined ? '' : t(name);
  }
  if (kind === 'album') return albums.find((album) => album.id === id)?.name ?? '';
  if (kind === 'source') return id === 'icloud' ? t('iCloud Photos') : 'Immich';
  if (kind === 'memory') {
    const memory = memories.find((one) => one.id === id);
    return memory ? memoryName(memory, system, t)[0] : '';
  }
  return id;
}

export const photoName = ({ title, filename }: LibraryPhoto): string =>
  title === '' ? filename : title;
