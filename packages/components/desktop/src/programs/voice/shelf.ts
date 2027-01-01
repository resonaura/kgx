/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId } from '../notes/text/types.js';
import { PLAIN, placeOf, type Recording } from './library/types.js';
import { copyName } from './library/view.js';
import type { VoiceSession } from './session.js';
import { decodeWav, encodeWav, type Sound } from './sound/wav.js';

const DAY = 86_400_000;

/** What is done with whole recordings and with folders of them. */
export class Shelf {
  constructor(private readonly session: VoiceSession) {}

  /** Adds a recording like another, with this sound. */
  async add(like: Partial<Recording> & Pick<Recording, 'name'>, sound: Sound): Promise<void> {
    const id = newId();
    await this.session.host.files.write(id, encodeWav(sound));
    const recording: Recording = {
      folder: null,
      favorite: false,
      words: null,
      listening: PLAIN,
      made: this.session.now(),
      ...like,
      id,
      deleted: null,
      seconds: sound.samples.length / sound.rate,
    };
    this.session.store.set((library) => ({
      ...library,
      recordings: [recording, ...library.recordings].toSorted(
        (one, other) => other.made - one.made,
      ),
    }));
    this.session.choose(id);
    void this.session.icloud?.push(id);
  }
  async duplicate(id: string): Promise<void> {
    const recording = this.session.recording(id);
    try {
      const bytes = recording && (await this.session.host.files.read(id));
      const sound = bytes && decodeWav(bytes);
      if (recording && sound)
        await this.add(
          { ...recording, name: copyName(this.session.library, recording.name) },
          sound,
        );
    } catch (error) {
      this.session.failed(error);
    }
  }
  async bring(): Promise<void> {
    try {
      const picked = await this.session.host.pick();
      if (picked) await this.add({ name: picked.name.replace(/\.[^.]+$/, '') }, picked.sound);
    } catch (error) {
      this.session.failed(error);
    }
  }
  /** Puts recordings with the deleted ones; those that are there already go for good. */
  remove(ids: readonly string[]): void {
    const { recordings, preferences } = this.session.library;
    const gone = recordings.filter(({ id }) => ids.includes(id));
    if (gone.some(({ deleted }) => deleted !== null) || preferences.clear === 0)
      return this.session.set({ dialog: { kind: 'remove', ids } });
    const now = this.session.now();
    this.next(ids);
    for (const { id } of gone) this.session.change(id, { deleted: now });
  }
  recover(ids: readonly string[]): void {
    this.next(ids);
    for (const id of ids) this.session.change(id, { deleted: null });
  }
  /** Another one comes to the stage when that on it goes. */
  private next(gone: readonly string[]): void {
    const { recordings, preferences } = this.session.library;
    const { chosen, place } = preferences;
    if (chosen === null || !gone.includes(chosen)) return;
    const row = recordings.filter(
      ({ deleted, folder, favorite }) =>
        (deleted !== null) === (place === 'deleted') &&
        (placeOf(place) ? place !== 'favorites' || favorite : folder === place),
    );
    const at = row.findIndex(({ id }) => id === chosen);
    const left = (one: Recording): boolean => !gone.includes(one.id);
    this.session.choose((row.slice(at).find(left) ?? row.slice(0, at).findLast(left))?.id ?? null);
  }
  /** Lets go of recordings for good. */
  async forget(ids: readonly string[]): Promise<void> {
    for (const id of ids) this.session.icloud?.remove(id);
    this.next(ids);
    this.session.store.set((library) => ({
      ...library,
      recordings: library.recordings.filter(({ id }) => !ids.includes(id)),
    }));
    try {
      await Promise.all(ids.map((id) => this.session.host.files.remove(id)));
    } catch (error) {
      this.session.failed(error);
    }
  }
  /** Lets go of what was deleted long ago. */
  sweep(): void {
    const { preferences, recordings } = this.session.library;
    if (preferences.clear === null) return;
    const before = this.session.now() - preferences.clear * DAY;
    const old = recordings.filter(({ deleted }) => deleted !== null && deleted <= before);
    if (old.length > 0) void this.forget(old.map(({ id }) => id));
  }

  keepFolder(id: string | null, name: string): void {
    const own = id ?? newId();
    this.session.store.set((library) => ({
      ...library,
      folders:
        id === null
          ? [...library.folders, { id: own, name }]
          : library.folders.map((one) => (one.id === id ? { ...one, name } : one)),
    }));
    if (id === null) this.session.go(own);
  }
  /** The recordings of a folder go with it. */
  removeFolder(folder: string): void {
    if (this.session.library.preferences.place === folder) this.session.go('all');
    const inside = this.session.library.recordings.filter((one) => one.folder === folder);
    const now = this.session.now();
    this.next(inside.map(({ id }) => id));
    this.session.store.set((library) => ({
      ...library,
      folders: library.folders.filter(({ id }) => id !== folder),
      recordings: library.recordings.map((one) =>
        one.folder === folder ? { ...one, folder: null, deleted: one.deleted ?? now } : one,
      ),
    }));
  }
}
