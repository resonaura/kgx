/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from '../sync/index.js';
import type { Word } from './library/types.js';
import type { Piece } from './sound/flow.js';
import type { Sound } from './sound/wav.js';

/** Keeps the sound of recordings by their ids, each as a WAV. */
export interface SoundFiles {
  /** Null where there is none. */
  readonly read: (id: string) => Promise<Uint8Array | null>;
  readonly write: (id: string, bytes: Uint8Array) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
}

export interface Listener {
  readonly heard: (samples: Int16Array) => void;
  /** The microphone was taken away. */
  readonly gone: () => void;
}
/** Something that goes on until it is stopped. */
export interface Going {
  readonly stop: () => void | Promise<void>;
}

export interface Speaker extends Going {
  /** The sample of the recording that is heard now. */
  readonly at: () => number;
}

export interface Speech {
  /** What is said may leave the computer to be written down. */
  readonly sends?: boolean;
  /** Whether background auto-transcription is enabled in System Settings. */
  readonly autoTranscribe?: () => boolean;
  /** Writes down what is said into the microphone now. Times are from its beginning. */
  readonly live?: (language: string, heard: (words: readonly Word[]) => void) => Going;
  /** Writes down what is said in a recording. */
  readonly read?: (
    sound: Sound,
    language: string,
    signal: AbortSignal,
    options?: { readonly background?: boolean },
  ) => Promise<readonly Word[]>;
}

export interface VoiceHost {
  readonly files: SoundFiles;
  /** Listens to the microphone. Null where the person does not let it. */
  readonly listen: (rate: number, listener: Listener) => Promise<Going | null>;
  readonly play: (rate: number, pieces: Iterator<Piece>, ended: () => void) => Speaker;
  /** False when the person changed their mind. */
  readonly save: (name: string, bytes: Uint8Array) => Promise<boolean>;
  /** Asks for a file with sound; null when none was chosen. */
  readonly pick: () => Promise<{ readonly name: string; readonly sound: Sound } | null>;
  /** Makes an M4A, where the computer can. */
  readonly m4a?: (sound: Sound, title: string) => Promise<Uint8Array>;
  /** Decodes downloaded remote audio (e.g. M4A/MP3 from iCloud) into PCM samples. */
  readonly decodeAudio?: (bytes: Uint8Array, name: string) => Promise<Sound | null>;
  /** Optional system Apple Account for two-way iCloud Drive Voice Memos sync. */
  readonly apple?: AppleAccount;
  readonly speech?: Speech;
  /** Lets the window go on in the middle of long work. */
  readonly rest: () => Promise<void>;
}
