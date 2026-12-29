/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WebAnswer, WebRequest } from '../../programs/shortcuts/index.js';

/** Reads a text aloud; ends when it is read. */
export function speakOnPage():
  ((text: string, language: string, signal: AbortSignal) => Promise<void>) | undefined {
  const voice = globalThis.speechSynthesis;
  if (!voice || typeof SpeechSynthesisUtterance === 'undefined') return undefined;
  return (text, language, signal) =>
    new Promise((resolve, reject) => {
      const said = new SpeechSynthesisUtterance(text);
      const stop = (): void => {
        voice.cancel();
        reject(signal.reason);
      };
      said.lang = language;
      said.onend = () => {
        signal.removeEventListener('abort', stop);
        resolve();
      };
      said.onerror = ({ error }) => {
        signal.removeEventListener('abort', stop);
        reject(new Error(error));
      };
      signal.addEventListener('abort', stop, { once: true });
      voice.speak(said);
    });
}

const LARGEST = 32 * 1024 * 1024;
export async function fetchOnPage(
  { url, method, headers, body }: WebRequest,
  signal: AbortSignal,
): Promise<WebAnswer> {
  const answer = await fetch(url, {
    method,
    headers,
    signal,
    // Who the person is on that site is not for a shortcut to use.
    credentials: 'omit',
    ...(body === undefined ? {} : { body }),
  });
  if (Number(answer.headers.get('content-length')) > LARGEST)
    throw new Error('The answer is too large.');
  return {
    status: answer.status,
    mime: (answer.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '',
    bytes: new Uint8Array(await answer.arrayBuffer()),
  };
}
