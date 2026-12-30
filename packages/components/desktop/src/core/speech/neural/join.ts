/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../value.js';
import type { SpeechPort, SpeechState } from '../port.js';
import type { VoicePack } from './pack.js';
import { NEURAL_VOICES, speakerOf } from './voices.js';

/**
 * The voice of the system beside those that the computer has by itself. It speaks once its files
 * are here; until then, and in languages that it does not know, the others do.
 */
export function joinSpeech(
  others: SpeechPort | undefined,
  own: SpeechPort,
  pack: VoicePack,
): SpeechPort {
  const here = (): boolean => pack.state().kind === 'here';
  const now = (): SpeechState => {
    const other = others?.state();
    return {
      voices: [...(here() ? NEURAL_VOICES : []), ...(other?.voices ?? [])],
      speaking: own.state().speaking || other?.speaking === true,
      ...(other?.intones === undefined ? {} : { intones: other.intones }),
    };
  };
  const value = createValue(now());
  const again = (): void => value.set(now);
  own.subscribe(again);
  pack.subscribe(again);
  others?.subscribe(again);
  const stop = (): void => {
    own.stop();
    others?.stop();
  };
  return {
    state: value.state,
    subscribe: value.subscribe,
    pack,
    stop,
    speak: async (what) => {
      stop();
      if (here() && speakerOf(what.voice, what.language)) return own.speak(what);
      if (!others) throw new Error('There is no voice for this language.');
      return others.speak(what);
    },
  };
}
