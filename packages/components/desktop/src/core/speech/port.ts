/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../ports.js';
import type { VoicePack } from './neural/pack.js';

export interface Voice {
  readonly id: string;
  readonly name: string;
  /** As `en-GB`. */
  readonly language: string;
  /** False for one that a service on the network speaks with. */
  readonly local: boolean;
  /** Speaks like a person. */
  readonly natural?: boolean;
}
export interface SpeechState {
  readonly voices: readonly Voice[];
  readonly speaking: boolean;
  /** Its voices can be told how much they go up and down. */
  readonly intones?: boolean;
}
export interface Utterance {
  readonly text: string;
  /** The voice of the system for the language when it is left out or gone. */
  readonly voice?: string | undefined;
  readonly language?: string | undefined;
  /** 1 is how the voice speaks by itself, 2 is twice as fast. */
  readonly rate?: number | undefined;
  /** From 0 to 2, where 1 is the pitch of the voice itself. */
  readonly pitch?: number | undefined;
  /** From 0 to 1. */
  readonly volume?: number | undefined;
  /** From 0, which is flat, to 2, where 1 is how the voice itself goes up and down. */
  readonly intonation?: number | undefined;
}

/** Speaks with the voices of the system. */
export interface SpeechPort extends Port<SpeechState> {
  /** Ends what is spoken now. Resolves with `false` when it was itself ended before its end. */
  readonly speak: (what: Utterance) => Promise<boolean>;
  readonly stop: () => void;
  /** The files of the voice of the system, where it can have them. */
  readonly pack?: VoicePack;
}

/** The voice that suits a language best: of the same country, on the computer, or any. */
export function voiceFor(voices: readonly Voice[], language: string): Voice | undefined {
  const tag = language.toLowerCase().replace('_', '-');
  const [tongue = ''] = tag.split('-');
  const same = voices.filter((one) => one.language.toLowerCase().split(/[-_]/)[0] === tongue);
  const points = (one: Voice): number =>
    (one.language.toLowerCase().replace('_', '-') === tag ? 2 : 0) +
    (one.local ? 1 : 0) +
    (one.natural ? 4 : 0);
  return [...same].sort((a, b) => points(b) - points(a))[0];
}
