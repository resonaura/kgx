/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SpeechPort, SpeechState, Voice } from '../../core/speech/port.js';
import { createValue } from '../../core/value.js';

const voicesNow = (): readonly Voice[] =>
  speechSynthesis.getVoices().map(({ voiceURI, name, lang, localService }) => ({
    id: voiceURI,
    name,
    language: lang.replace('_', '-'),
    local: localService,
  }));

/** The voices of the system, as the browser hands them on. */
export function pageSpeech(): SpeechPort | undefined {
  if (typeof speechSynthesis === 'undefined') return undefined;
  // Browsers learn of the voices after the page is there.
  const value = createValue<SpeechState>({ voices: voicesNow(), speaking: false });
  speechSynthesis.addEventListener('voiceschanged', () =>
    value.set((was) => ({ ...was, voices: voicesNow() })),
  );
  let end: ((whole: boolean) => void) | undefined;
  const stop = (): void => {
    const was = end;
    end = undefined;
    speechSynthesis.cancel();
    value.set((state) => (state.speaking ? { ...state, speaking: false } : state));
    was?.(false);
  };
  return {
    state: value.state,
    subscribe: value.subscribe,
    stop,
    speak: ({ text, voice, language, rate = 1, pitch = 1, volume = 1 }) => {
      stop();
      const said = new SpeechSynthesisUtterance(text);
      const found = speechSynthesis.getVoices().find(({ voiceURI }) => voiceURI === voice);
      if (found) said.voice = found;
      const lang = found?.lang ?? language;
      if (lang) said.lang = lang;
      Object.assign(said, { rate, pitch, volume });
      return new Promise((resolve, reject) => {
        const mine = (whole: boolean): void => {
          value.set((state) => ({ ...state, speaking: false }));
          resolve(whole);
        };
        end = mine;
        said.addEventListener('end', () => {
          if (end !== mine) return;
          end = undefined;
          mine(true);
        });
        said.addEventListener('error', ({ error }) => {
          if (end !== mine) return;
          end = undefined;
          if (error === 'canceled' || error === 'interrupted') return mine(false);
          value.set((state) => ({ ...state, speaking: false }));
          reject(new Error(`The voice failed: ${error}`));
        });
        value.set((state) => ({ ...state, speaking: true }));
        speechSynthesis.speak(said);
      });
    },
  };
}
