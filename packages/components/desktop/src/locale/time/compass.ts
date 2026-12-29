/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '../state.js';

/** North, east, south and west, as the language shortens them. */
const LETTERS: Readonly<Record<string, string>> = {
  de: 'N O S W',
  en: 'N E S W',
  es: 'N E S O',
  fr: 'N E S O',
  it: 'N E S O',
  ja: '北 東 南 西',
  ko: '북 동 남 서',
  pl: 'N E S W',
  pt: 'N E S O',
  ru: 'С В Ю З',
  uk: 'Пн Сх Пд Зх',
  zh: '北 东 南 西',
  'zh-Hant': '北 東 南 西',
};

function lettersOf(s: TimeLocale): { readonly at: readonly string[]; readonly chinese: boolean } {
  for (const tag of s.preferredLanguages) {
    const { language, script } = new Intl.Locale(tag).maximize();
    const found = LETTERS[`${language}-${script ?? ''}`] ?? LETTERS[language];
    if (found) return { at: found.split(' '), chinese: language === 'zh' };
  }
  return { at: 'N E S W'.split(' '), chinese: false };
}

/** One of the sixteen points: `ESE`, `ВЮВ`, `東南東`, `东南偏东`. */
export function compassPoint(s: TimeLocale, degrees: number): string {
  const { at, chinese } = lettersOf(s);
  const point = Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16;
  const main = (quarter: number): string => at[quarter % 4] ?? '';
  if (point % 4 === 0) return main(point / 4);
  // Between two main points. The name begins with north or south, in Chinese with east or west.
  const quarter = Math.floor(point / 4);
  const [vertical, level] =
    quarter % 2 === 0 ? [main(quarter), main(quarter + 1)] : [main(quarter + 1), main(quarter)];
  const half = chinese ? level + vertical : vertical + level;
  if (point % 4 === 2) return half;
  const near = point % 4 === 1 ? main(quarter) : main(quarter + 1);
  return chinese ? `${half}偏${near}` : near + half;
}
