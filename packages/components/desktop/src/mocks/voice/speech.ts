/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Speech } from '../../programs/voice/index.js';
import type { Word } from '../../programs/voice/library/types.js';

interface Results {
  readonly length: number;
  readonly [index: number]: { readonly [index: number]: { readonly transcript: string } };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { readonly results: Results }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  start(): void;
  stop(): void;
}
type Recognitions = new () => Recognition;

/** The recognition of the browser, which TypeScript does not know yet. */
function recognitions(): Recognitions | undefined {
  for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
    const found: unknown = Reflect.get(globalThis, name);
    if (isRecognizer(found)) return found;
  }
  return undefined;
}
const isRecognizer = (value: unknown): value is Recognitions => typeof value === 'function';

/** A word is told a moment after it was said, and takes about so long for each letter. */
const LATE = 0.25;
const LETTER = 0.07;

/** Gives each word the time when it was first seen. */
export function wordTimes(): (texts: readonly string[], now: number) => readonly Word[] {
  const seen: number[] = [];
  return (texts, now) => {
    seen.length = Math.min(seen.length, texts.length);
    while (seen.length < texts.length) seen.push(now);
    const words: Word[] = [];
    texts.forEach((text, at) => {
      const before = words.at(-1)?.to ?? 0;
      // Several that came at once were said one after another.
      const same = seen.lastIndexOf(seen[at] ?? 0) - at;
      const to = Math.max(before, (seen[at] ?? 0) - LATE - same * LETTER * 5);
      words.push({ text, to, from: Math.max(before, to - 0.08 - text.length * LETTER) });
    });
    return words;
  };
}

export function speechOnPage(): Speech | undefined {
  const Recognizer = recognitions();
  if (!Recognizer) return undefined;
  return {
    // Browsers may let a service of theirs do it.
    sends: true,
    live: (language, heard) => {
      const began = performance.now();
      const times = wordTimes();
      let kept: readonly string[] = [];
      let now: readonly string[] = [];
      let stopped = false;
      let refused = false;
      const recognizer = new Recognizer();
      recognizer.lang = language;
      recognizer.continuous = true;
      recognizer.interimResults = true;
      recognizer.onresult = ({ results }) => {
        now = Array.from({ length: results.length }, (_, at) => results[at]?.[0]?.transcript ?? '')
          .join(' ')
          .split(/\s+/)
          .filter(Boolean);
        heard(times([...kept, ...now], (performance.now() - began) / 1000));
      };
      recognizer.onerror = ({ error }) => {
        refused ||= error === 'not-allowed' || error === 'service-not-allowed';
      };
      // It stops by itself after a silence, and begins anew with nothing in it.
      recognizer.onend = () => {
        kept = [...kept, ...now];
        now = [];
        if (!stopped && !refused) recognizer.start();
      };
      recognizer.start();
      return {
        stop: () => {
          stopped = true;
          recognizer.stop();
        },
      };
    },
  };
}
