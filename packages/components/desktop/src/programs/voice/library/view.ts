/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Recording, VoiceLibrary, Word } from './types.js';

type Translate = (name: 'New Recording') => string;
const NEW = /^New Recording(?: (\d+))?$/;

/** The name of the next new recording, which is told in the language of the person. */
export function nextName({ recordings }: VoiceLibrary): string {
  const most = Math.max(
    0,
    ...recordings.map(({ name }) => {
      const found = NEW.exec(name);
      return found ? Number(found[1] ?? 1) : 0;
    }),
  );
  return most === 0 ? 'New Recording' : `New Recording ${most + 1}`;
}
export function nameOf({ name }: Pick<Recording, 'name'>, t: Translate): string {
  const found = NEW.exec(name);
  if (!found) return name;
  return found[1] ? `${t('New Recording')} ${found[1]}` : t('New Recording');
}

/** The name of a copy: the same with the next number that is free. */
export function copyName({ recordings }: VoiceLibrary, name: string): string {
  const own = name.replace(/ \d+$/, '');
  const names = new Set(recordings.map((one) => one.name));
  let number = 2;
  while (names.has(`${own} ${number}`)) number += 1;
  return `${own} ${number}`;
}

const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The recordings of a place, or those of everywhere that fit what is looked for. */
export function recordingsIn(
  { recordings }: VoiceLibrary,
  place: string,
  query: string,
  shown: (recording: Recording) => string = ({ name }) => name,
): readonly Recording[] {
  const wanted = plain(query.trim());
  if (wanted === '')
    return recordings.filter(({ deleted, favorite, folder }) =>
      place === 'deleted'
        ? deleted !== null
        : deleted === null &&
          (place === 'all' || (place === 'favorites' ? favorite : folder === place)),
    );
  return recordings.filter(
    (one) =>
      one.deleted === null &&
      (plain(shown(one)).includes(wanted) || wordsWith(one.words, wanted).length > 0),
  );
}

/** The words that begin where the phrase was said. */
export function wordsWith(words: readonly Word[] | null, query: string): readonly Word[] {
  const wanted = plain(query.trim());
  if (!words || wanted === '') return [];
  const starts: number[] = [];
  let all = '';
  for (const { text } of words) {
    starts.push(all.length);
    all += `${plain(text)} `;
  }
  const found: Word[] = [];
  for (let at = all.indexOf(wanted); at >= 0; at = all.indexOf(wanted, at + 1)) {
    const index = starts.findLastIndex((start) => start <= at);
    const word = words[index];
    if (word && found.at(-1) !== word) found.push(word);
  }
  return found;
}

/** The word that is said at a time, or the last one before it. */
export function wordAt(words: readonly Word[], seconds: number): number {
  return words.findLastIndex(({ from }) => from <= seconds);
}

/** The words of what is left when a part is cut out, or taken over by something new. */
export function wordsWithout(
  words: readonly Word[] | null,
  from: number,
  to: number,
  gap = to - from,
): readonly Word[] | null {
  return (
    words &&
    words.flatMap((word) => {
      const middle = (word.from + word.to) / 2;
      if (middle >= from && middle < to) return [];
      return middle < from ? [word] : [{ ...word, from: word.from - gap, to: word.to - gap }];
    })
  );
}
export const wordsWithin = (
  words: readonly Word[] | null,
  from: number,
  to: number,
): readonly Word[] | null =>
  words &&
  words.flatMap((word) => {
    const middle = (word.from + word.to) / 2;
    return middle >= from && middle < to
      ? [{ ...word, from: Math.max(0, word.from - from), to: word.to - from }]
      : [];
  });

/** A time of the recording: 00:12.45, and hours only where there are some. */
export function clockOf(seconds: number, fine = true): string {
  const parts = Math.max(0, Math.floor(seconds * 100 + 1e-6));
  const two = (value: number): string => String(value).padStart(2, '0');
  const whole = Math.floor(parts / 100);
  const [hours, minutes] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60];
  const start = hours > 0 ? `${hours}:${two(minutes)}` : fine ? two(minutes) : String(minutes);
  return `${start}:${two(whole % 60)}${fine ? `.${two(parts % 100)}` : ''}`;
}
