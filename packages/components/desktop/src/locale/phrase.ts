/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isMessage, say, type Message } from './messages.js';

type Values = Readonly<Record<string, string | number>>;

/** What a program has to say, kept so that it is told in the language of the person. */
export interface Phrase {
  readonly text: Message;
  readonly values?: Values;
  /** The file or the like that this is about. It is told first. */
  readonly about?: string;
}
/** A plain text is what somebody else said, as the reason of a failure. */
export type Said = string | Phrase;

export const phrase = (text: Message, values?: Values): Phrase =>
  values ? { text, values } : { text };

/** Says a text of this system in some language. */
export type Tell = (text: Message, values?: Values) => string;
export const inEnglish: Tell = (text, values) => say(['en-US'], text, values);

export const phraseWords = (said: Said, t: Tell): string => {
  if (typeof said !== 'string') {
    const words = t(said.text, said.values);
    return said.about === undefined ? words : `${said.about}: ${words}`;
  }
  return isMessage(said) ? t(said) : said;
};
