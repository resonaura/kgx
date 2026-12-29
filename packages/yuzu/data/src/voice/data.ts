/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  plainRecording,
  readVoice,
  type Recording,
  type VoiceChange,
  type VoiceLibrary,
} from '@kgx/desktop/data';
import { asc, desc, inArray } from 'drizzle-orm';
import { openDatabase } from '../sqlite/database.js';
import { parsed, putPreferences, readPreferences } from '../sqlite/shared.js';
import { folders, MIGRATIONS, recordings } from './schema.js';

export interface VoiceDataOptions {
  readonly file: string;
  readonly readOnly?: boolean;
}

export interface VoiceData {
  readonly readOnly?: string;
  readonly load: () => VoiceLibrary | null;
  readonly save: (change: VoiceChange) => void;
  readonly close: () => void;
}

/** What is known of the recordings of a person, in SQLite. A window runs it aside. */
export function openVoiceData({ file, readOnly = false }: VoiceDataOptions): VoiceData {
  const database = openDatabase({ file, migrations: MIGRATIONS, readOnly });
  const { query } = database;
  const putRecording = (recording: Recording): void => {
    const row = {
      name: recording.name,
      made: recording.made,
      seconds: recording.seconds,
      body: JSON.stringify(plainRecording(recording)),
    };
    query
      .insert(recordings)
      .values({ id: recording.id, ...row })
      .onConflictDoUpdate({ target: recordings.id, set: row })
      .run();
  };
  return {
    ...(database.readOnly === undefined ? {} : { readOnly: database.readOnly }),
    load: () => {
      const preferences = readPreferences(database);
      // Nothing was ever saved here. All of the recordings may have been deleted since.
      if (Object.keys(preferences).length === 0) return null;
      const all = query.select({ body: recordings.body }).from(recordings);
      return readVoice({
        folders: query.select().from(folders).orderBy(asc(folders.place)).all(),
        recordings: all
          .orderBy(desc(recordings.made))
          .all()
          .map(({ body }) => parsed(body)),
        preferences,
      });
    },
    save: (change) =>
      database.together(() => {
        if (change.folders) {
          query.delete(folders).run();
          for (const [place, { id, name }] of change.folders.entries())
            query.insert(folders).values({ id, name, place }).run();
        }
        for (const recording of change.recordings ?? []) putRecording(recording);
        if (change.goneRecordings)
          query
            .delete(recordings)
            .where(inArray(recordings.id, [...change.goneRecordings]))
            .run();
        putPreferences(database, change.preferences);
      }),
    close: database.close,
  };
}
