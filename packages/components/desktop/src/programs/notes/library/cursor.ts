/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { ICLOUD_PREFIX } from './sync-helpers.js';
import type { Library } from './types.js';

interface PersistedCursor {
  readonly address: string;
  readonly syncToken?: string;
  readonly folders?: Readonly<Record<string, string>>;
  readonly pins?: boolean;
}

export class NotesCursor {
  address = '';
  token: string | undefined;
  folders: Readonly<Record<string, string>> = {};
  pins = false;

  constructor(private readonly port?: StorePort) {}

  load(address: string): void {
    if (this.address === address) return;
    this.address = address;
    this.token = undefined;
    this.pins = false;
    this.folders = {};
    const raw = this.port?.load();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as PersistedCursor;
      if (parsed.address !== address) return;
      if (typeof parsed.syncToken === 'string') this.token = parsed.syncToken;
      if (parsed.folders && typeof parsed.folders === 'object')
        this.folders = { ...parsed.folders };
      this.pins = parsed.pins === true;
    } catch {
      // An unreadable cursor starts a full pull.
    }
  }

  advance(token: string | undefined, folders: Readonly<Record<string, string>>): void {
    if (!this.address) return;
    const next: PersistedCursor = {
      address: this.address,
      ...(token ? { syncToken: token } : {}),
      folders,
      pins: true,
    };
    this.port?.save(JSON.stringify(next));
    this.token = token;
    this.folders = folders;
    this.pins = true;
  }
}

/** UserSpecific records arrive independently of their note, including pin-only deltas. */
export function applyPins(library: Library, pins: ReadonlyMap<string, boolean>): Library {
  if (!pins.size) return library;
  let changed = false;
  const notes = library.notes.map((note) => {
    const { source } = note;
    if (
      !source?.key.startsWith(ICLOUD_PREFIX) ||
      note.deleted !== undefined ||
      note.edited > source.edited
    )
      return note;
    const pinned = pins.get(source.key.slice(ICLOUD_PREFIX.length));
    if (pinned === undefined || pinned === note.pinned) return note;
    changed = true;
    return { ...note, pinned };
  });
  return changed ? { ...library, notes } : library;
}
