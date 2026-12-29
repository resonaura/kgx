/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isMessage, type Message } from './messages.js';

type Values = Readonly<Record<string, string | number>>;

/** What a program has to say, kept so that it is told in the language of the person. */
export interface Phrase {
  readonly text: Message;
  readonly values?: Values;
}
/** A plain text is what somebody else said, as the reason of a failure. */
export type Said = string | Phrase;

export const phrase = (text: Message, values?: Values): Phrase =>
  values ? { text, values } : { text };

export const phraseWords = (said: Said, t: (key: Message, values?: Values) => string): string => {
  if (typeof said !== 'string') return t(said.text, said.values);
  return isMessage(said) ? t(said) : said;
};
