/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { tuneLength, tuneOf } from '../sound/tune.js';
import { encodeWav } from '../sound/wav.js';
import { EMPTY_VOICE, PLAIN, type VoiceLibrary } from './types.js';

const RATE = 32_000;
const TUNES = { 'first-hum': 'hum', 'first-strings': 'strings' } as const;
const DAY = 86_400_000;

const soundOf = (id: string) => {
  const kind = Object.entries(TUNES).find(([name]) => name === id)?.[1];
  return kind && tuneOf(kind, RATE);
};

/** The sound of a recording that is there from the beginning; null for any other. */
export function firstSound(id: string): Uint8Array | null {
  const sound = soundOf(id);
  return sound ? encodeWav(sound) : null;
}

/** What a new person finds to try. */
export function firstVoice(now: number = Date.now()): VoiceLibrary {
  const one = (id: keyof typeof TUNES, name: string, made: number, favorite: boolean) => {
    return {
      id,
      name,
      made,
      seconds: tuneLength(TUNES[id], RATE) / RATE,
      favorite,
      folder: 'ideas',
      deleted: null,
      words: null,
      listening: PLAIN,
    };
  };
  return {
    ...EMPTY_VOICE,
    folders: [{ id: 'ideas', name: 'Ideas' }],
    recordings: [
      one('first-hum', 'Melody Idea', now - 5 * 3_600_000, true),
      one('first-strings', 'Guitar Idea', now - 2 * DAY, false),
    ],
    preferences: { ...EMPTY_VOICE.preferences, chosen: 'first-hum' },
  };
}
