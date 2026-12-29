/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { MenuEntry } from '@kgx/ui';
import { useSystemTimeLocale } from './system.js';
import { say, isMessage, type Message } from './messages.js';
import { useWords } from './languages/load.js';
export {
  translate,
  say,
  languageOf,
  isMessage,
  SPOKEN,
  type Message,
  type Language,
} from './messages.js';
export function useTranslation() {
  const languages = useSystemTimeLocale().preferredLanguages;
  const words = useWords();
  return React.useCallback(
    (key: Message, params?: Readonly<Record<string, string | number>>) =>
      say(languages, key, params),
    // The words come after the first frame, and what is on the screen is said again.
    [languages, words],
  );
}
export function useLocalize() {
  const t = useTranslation();
  return React.useMemo(() => {
    function localize(value: string): string;
    function localize<None extends null | undefined>(value: string | None): string | None;
    function localize(value: string | null | undefined) {
      return value && isMessage(value) ? t(value) : value;
    }
    return localize;
  }, [t]);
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

/** The choices of a control, with their labels in the language of the person. */
export const localizeItems = <T extends { readonly label: string }>(
  items: readonly T[],
  localize: (value: string) => string,
): readonly T[] => items.map((item) => ({ ...item, label: localize(item.label) }));
