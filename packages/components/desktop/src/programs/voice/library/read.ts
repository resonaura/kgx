/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  CLEARS,
  EMPTY_VOICE,
  PLAIN,
  placeOf,
  SPEEDS,
  type Folder,
  type Recording,
  type VoiceLibrary,
  type Word,
} from './types.js';

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** A word is kept as its text and its two times in hundredths of a second. */
const plainWord = ({ text: word, from, to }: Word): readonly unknown[] => [
  word,
  Math.round(from * 100),
  Math.round(to * 100),
];
function readWord(value: unknown): readonly Word[] {
  const [word, from, to] = list(value);
  if (typeof word !== 'string' || word === '' || !isTime(from) || !isTime(to)) return [];
  return [{ text: word, from: from / 100, to: Math.max(from, to) / 100 }];
}

export const plainRecording = (recording: Recording): Fields => ({
  ...recording,
  words: recording.words && recording.words.map(plainWord),
});

/** Takes what is good of a saved recording. */
export function readRecording(value: unknown): Recording | null {
  const saved = fields(value);
  const id = text(saved.id);
  // The name of a file is made of it.
  if (!/^[\w-]+$/.test(id)) return null;
  const listening = fields(saved.listening);
  return {
    id,
    name: text(saved.name),
    made: isTime(saved.made) ? saved.made : 0,
    seconds: isTime(saved.seconds) ? saved.seconds : 0,
    folder: text(saved.folder) || null,
    favorite: saved.favorite === true,
    deleted: isTime(saved.deleted) ? saved.deleted : null,
    words: Array.isArray(saved.words) ? saved.words.flatMap(readWord) : null,
    listening: {
      speed: SPEEDS.find((speed) => speed === listening.speed) ?? PLAIN.speed,
      skip: listening.skip === true,
      enhance: listening.enhance === true,
    },
  };
}

function readFolder(value: unknown): readonly Folder[] {
  const { id, name } = fields(value);
  return text(id) === '' || placeOf(text(id)) ? [] : [{ id: text(id), name: text(name) }];
}

/** Takes what is good of a saved library; null where the value is none. */
export function readVoice(value: unknown): VoiceLibrary | null {
  const saved = fields(value);
  if (!Array.isArray(saved.recordings)) return null;
  const folders = list(saved.folders).flatMap(readFolder);
  const known = new Set(folders.map(({ id }) => id));
  const recordings = saved.recordings.flatMap((one) => {
    const recording = readRecording(one);
    if (!recording) return [];
    const { folder } = recording;
    return [folder !== null && !known.has(folder) ? { ...recording, folder: null } : recording];
  });
  const kept = fields(saved.preferences);
  const { preferences } = EMPTY_VOICE;
  const place = text(kept.place);
  const chosen = text(kept.chosen);
  const clear = CLEARS.find((one) => one === kept.clear);
  return {
    folders,
    recordings: recordings.toSorted((one, other) => other.made - one.made),
    preferences: {
      place: placeOf(place) || known.has(place) ? place : preferences.place,
      chosen: recordings.some(({ id }) => id === chosen) ? chosen : null,
      sidebar: kept.sidebar !== false,
      quality: kept.quality === 'full' ? 'full' : 'small',
      clear: clear === undefined ? preferences.clear : clear,
      transcribe: kept.transcribe === true,
    },
  };
}

export const writeVoice = (library: VoiceLibrary): string =>
  JSON.stringify({ ...library, recordings: library.recordings.map(plainRecording) });

export function readVoiceText(source: string): VoiceLibrary | null {
  try {
    return readVoice(JSON.parse(source));
  } catch {
    // The caller keeps the text, which another version may have written.
    return null;
  }
}
