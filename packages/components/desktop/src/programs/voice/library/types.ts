/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Repository } from '../../keep/kept.js';

/** A word that was heard, and when, in seconds from the beginning. */
export interface Word {
  readonly text: string;
  readonly from: number;
  readonly to: number;
}

/** How a recording is listened to. */
export interface Listening {
  readonly speed: number;
  readonly skip: boolean;
  readonly enhance: boolean;
}
export const PLAIN: Listening = { speed: 1, skip: false, enhance: false };
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export interface Recording {
  readonly id: string;
  readonly name: string;
  /** When it was begun. */
  readonly made: number;
  readonly seconds: number;
  readonly folder: string | null;
  readonly favorite: boolean;
  /** When it was put with the deleted ones; null for one that is there. */
  readonly deleted: number | null;
  /** Null until it was written down; empty where nothing was said. */
  readonly words: readonly Word[] | null;
  readonly listening: Listening;
}
export interface Folder {
  readonly id: string;
  readonly name: string;
}

export const PLACES = ['all', 'favorites', 'deleted'] as const;
export type Place = (typeof PLACES)[number];
export const placeOf = (id: string): Place | undefined => PLACES.find((place) => place === id);

export const QUALITIES = ['small', 'full'] as const;
export type Quality = (typeof QUALITIES)[number];
export const RATES: Readonly<Record<Quality, number>> = { small: 32_000, full: 48_000 };
/** After how many days deleted recordings go; at once, and never. */
export const CLEARS = [0, 1, 7, 30, null] as const;
export type Clear = (typeof CLEARS)[number];

export interface VoicePreferences {
  /** One of the places, or the id of a folder. */
  readonly place: string;
  readonly chosen: string | null;
  readonly sidebar: boolean;
  readonly quality: Quality;
  readonly clear: Clear;
  /** Whether words are written down while recording. */
  readonly transcribe: boolean;
}
export interface VoiceLibrary {
  /** The newest first. */
  readonly recordings: readonly Recording[];
  readonly folders: readonly Folder[];
  readonly preferences: VoicePreferences;
}
export interface VoiceChange {
  readonly folders?: readonly Folder[];
  readonly recordings?: readonly Recording[];
  readonly goneRecordings?: readonly string[];
  readonly preferences?: VoicePreferences;
}
export type VoiceRepository = Repository<VoiceLibrary, VoiceChange>;

export const EMPTY_VOICE: VoiceLibrary = {
  recordings: [],
  folders: [],
  preferences: {
    place: 'all',
    chosen: null,
    sidebar: true,
    quality: 'small',
    clear: 30,
    transcribe: false,
  },
};
