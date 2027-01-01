/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { memoriesOf, type Memory } from './times.js';
import { photosIn } from './photos.js';
import type { LibraryPhoto } from './types.js';

// Library snapshots are immutable. Releasing one releases its lazy indexes as well.
type Snapshot = readonly LibraryPhoto[];
const memories = new WeakMap<Snapshot, readonly Memory[]>();
const indexes = new WeakMap<Snapshot, Map<string, LibraryPhoto>>();

export function memoriesFor(photos: Snapshot) {
  let made = memories.get(photos);
  if (!made) {
    made = memoriesOf(photosIn(photos, 'library', []), Date.now());
    memories.set(photos, made);
  }
  return made;
}
export function photoById(photos: Snapshot, id: string) {
  let index = indexes.get(photos);
  if (!index) {
    index = new Map();
    for (const photo of photos) if (!index.has(photo.id)) index.set(photo.id, photo);
    indexes.set(photos, index);
  }
  return index.get(id) ?? null;
}
