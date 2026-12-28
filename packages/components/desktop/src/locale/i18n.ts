/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { MenuEntry } from '@kgx/ui';
import { useSystemTimeLocale } from './system.js';
import { translate, isMessage, languageOf, type Message } from './messages.js';
export {
  translate,
  languageOf,
  isMessage,
  SPOKEN,
  type Message,
  type Language,
} from './messages.js';
export function useTranslation() {
  const language = languageOf(useSystemTimeLocale().preferredLanguages);
  return React.useCallback(
    (key: Message, params?: Readonly<Record<string, string | number>>) =>
      translate(language, key, params),
    [language],
  );
}
export function useLocalize() {
  const t = useTranslation();
  return React.useCallback((value: string) => (isMessage(value) ? t(value) : value), [t]);
}

/** The entries that a person named: their notes, folders, calendars and documents. */
const THEIRS: ReadonlySet<string> = new Set([
  'Move To',
  'Recover To',
  'Recent Notes',
  'Open Recent',
  'New Events Go Here',
]);
/** The menus of a program in the language of the person. Only what the system names is translated. */
export function localizeMenu(
  entries: readonly MenuEntry[],
  localize: (value: string) => string,
): readonly MenuEntry[] {
  return entries.map((entry) => {
    if (entry === 'separator' || !('label' in entry) || typeof entry.label !== 'string')
      return entry;
    const label = localize(entry.label);
    if (!('submenu' in entry) || !entry.submenu || THEIRS.has(entry.label))
      return { ...entry, label };
    return { ...entry, label, submenu: localizeMenu(entry.submenu, localize) };
  });
}
