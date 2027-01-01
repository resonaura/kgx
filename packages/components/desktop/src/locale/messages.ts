/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ENGLISHES, englishOf, spelled } from './languages/english.js';
import { labels } from './labels.js';
import { wordsOf, type Words } from './languages/words.js';

import { devices } from './devices.js';
import { appearance } from './appearance.js';
import { login } from './login.js';
import { surfaces } from './surfaces.js';
import { panels } from './panels.js';
import { native } from './native.js';
import { privacy } from './privacy.js';
import { shortcuts } from './shortcuts.js';
import { controls } from './controls.js';
import { cities } from './cities.js';
import { clock } from './clock.js';
import { weather } from './weather.js';
import { widgets } from './widgets.js';
import { menus } from './menus.js';
import { monitor } from './monitor.js';
import { sight } from './sight.js';
import { wireless } from './connections/wifi.js';
import { displayWords } from './connections/displays.js';
import { bluetoothWords } from './connections/bluetooth.js';
import { castWords } from './connections/cast.js';
import { audioWords } from './connections/audio.js';
import { midiWords } from './connections/midi.js';
import { locatorWords } from './programs/apps/locator.js';
import { messagesWords } from './programs/apps/messages.js';
const messages = {
  ...messagesWords,
  ...locatorWords,
  ...midiWords,
  ...audioWords,
  ...castWords,
  ...monitor,
  ...sight,
  ...wireless,
  ...bluetoothWords,
  ...displayWords,
  ...cities,
  ...weather,
  ...clock,
  ...widgets,
  ...privacy,
  ...shortcuts,
  ...controls,
  ...menus,
  ...native,
  ...panels,
  ...surfaces,
  ...appearance,
  ...login,
  ...labels,
  ...devices,
} satisfies Record<string, readonly [string, string]>;
export type Message = keyof typeof messages;
export const SPOKEN = [...ENGLISHES, 'ru'] as const;
export type Language = (typeof SPOKEN)[number];
/** The language that the system speaks whole and that this one is a variant of. */
function spoken(wanted: string): Language | undefined {
  const found = SPOKEN.find((language) => language === wanted);
  if (found) return found;
  const { language, region } = new Intl.Locale(wanted);
  if (language === 'en') return englishOf(region ?? 'US');
  return language === 'ru' ? 'ru' : undefined;
}
/** The first language of the person that the system speaks whole. */
export function languageOf(languages: readonly string[]): Language {
  for (const wanted of languages) {
    const found = spoken(wanted);
    if (found) return found;
  }
  return 'en-US';
}
const filled = (message: string, params: Readonly<Record<string, string | number>>): string =>
  message.replace(/\{(\w+)\}/g, (all, k: string) => String(params[k] ?? all));
/** The message in the first language of the person that has it. */
export function say(
  languages: readonly string[],
  key: Message,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const pair = Object.hasOwn(messages, key) ? messages[key] : undefined;
  if (!pair) return filled(String(key), params);
  const [english] = pair;
  // One English word may be two in another language: then the pack has it by the key as well.
  const wordOf = (words: Words): string | undefined =>
    [key, english].flatMap(
      (word) => (Object.hasOwn(words, word) ? words[word] : undefined) ?? [],
    )[0];
  for (const wanted of languages) {
    const whole = spoken(wanted);
    if (whole) return translate(whole, key, params);
    const words = wordsOf(wanted);
    const word = words && wordOf(words);
    if (word !== undefined) return filled(word, params);
  }
  return translate('en-US', key, params);
}
export function translate(
  language: Language,
  key: Message,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const pair = Object.hasOwn(messages, key) ? messages[key] : undefined;
  if (!pair) return filled(String(key), params);
  const [english, russian] = pair;
  const message = language === 'ru' ? russian : spelled(english, language);
  return filled(message, params);
}
export const isMessage = (key: string): key is Message => Object.hasOwn(messages, key);
/** What a pack of words can translate. */
export const ENGLISH: ReadonlySet<string> = new Set(Object.values(messages).map(([text]) => text));
