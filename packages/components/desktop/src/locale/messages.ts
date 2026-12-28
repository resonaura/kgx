/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { labels } from './labels.js';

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
const messages = {
  ...monitor,
  ...sight,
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
export type Language = 'en' | 'ru';
export function languageOf(languages: readonly string[]): Language {
  return languages.find((l): l is Language => l === 'ru' || l === 'en') ?? 'en';
}
export function translate(
  language: Language,
  key: Message,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const message = messages[key][language === 'ru' ? 1 : 0];
  return message.replace(/\{(\w+)\}/g, (all, k: string) => String(params[k] ?? all));
}
export const isMessage = (key: string): key is Message => Object.hasOwn(messages, key);
