/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { say } from '../../../locale/messages.js';
import type { TimeLocale } from '../../../locale/state.js';
import { formatMoment } from '../../../locale/system.js';
import { safe } from './letter.js';
import { shownName, writeAddress } from './people.js';
import type { Message } from './types.js';

const FULL = { dateStyle: 'long', timeStyle: 'short' } as const;

/** What stands over a letter that is answered. */
export function attribution({ at, from }: Message, locale: TimeLocale): string {
  const text = say(locale.preferredLanguages, 'On {date}, {name} wrote:', {
    date: formatMoment(locale, at, FULL),
    name: shownName(from),
  });
  return `<div>${safe(text)}</div><div><br></div>`;
}

/** What stands over a letter that is sent on or printed. */
export function forwardHead(message: Message, locale: TimeLocale): string {
  const { from, to, cc, subject, at } = message;
  const tell = (text: 'From' | 'To' | 'Cc' | 'Subject' | 'Date', value: string): string =>
    value === ''
      ? ''
      : `<div><b>${safe(say(locale.preferredLanguages, text))}:</b> ${safe(value)}</div>`;
  return [
    tell('From', writeAddress(from)),
    tell('Subject', subject),
    tell('Date', formatMoment(locale, at, FULL)),
    tell('To', to.map(writeAddress).join(', ')),
    tell('Cc', cc.map(writeAddress).join(', ')),
    '<div><br></div>',
  ].join('');
}

const at = (now: number, days: number, hour: number): number => {
  const day = new Date(now);
  day.setDate(day.getDate() + days);
  return day.setHours(hour, 0, 0, 0);
};
/** This evening, or none when it is there already. */
export const tonight = (now: number): number | null => {
  const evening = at(now, 0, 21);
  return evening > now + 600_000 ? evening : null;
};
export const tomorrow = (now: number): number => at(now, 1, 8);
