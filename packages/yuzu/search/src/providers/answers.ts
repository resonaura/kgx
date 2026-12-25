/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SearchIcon, SearchPreview } from '@kgx/desktop';
import { ownZone, wallAt } from '@kgx/desktop/data';
import { colourOf } from '../answers/colour.js';
import { daysOf } from '../answers/days.js';
import { signsOf } from '../answers/signs.js';
import { baseOf, sumOf, writeNumber } from '../answers/sum.js';
import { convert } from '../answers/units.js';
import { timeOf } from '../answers/zones.js';
import type { SearchHost } from '../host.js';
import type { Found, SearchProvider } from '../provider.js';

const UTC = { timeZone: 'UTC' } as const;
export const writeClock = (wall: number): string =>
  new Date(wall).toLocaleTimeString(undefined, { ...UTC, hour: '2-digit', minute: '2-digit' });
export const writeDate = (wall: number): string =>
  new Date(wall).toLocaleDateString(undefined, {
    ...UTC,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** Everything that is known at once, without a program and without the network. */
export function answers({ copy, now = Date.now, zone = ownZone() }: SearchHost): SearchProvider {
  const answer = (
    key: string,
    value: string,
    detail: string,
    icon: SearchIcon,
    more: Partial<SearchPreview> = {},
    plain = value,
  ): Found => ({
    key,
    score: 1,
    title: value,
    detail,
    icon,
    actions: [{ id: 'copy', label: 'Copy Answer', run: () => copy(plain) }],
    preview: { title: detail, large: value, ...more },
  });
  return {
    id: 'answer',
    group: 'Answer',
    priority: 200,
    search: (query) => {
      const found: Found[] = [];
      const sum = sumOf(query);
      if (sum !== null) {
        // Without the spaces that only help to read it.
        const plain = writeNumber(sum).replaceAll('\u2009', '').replaceAll(' ', '');
        found.push(answer('sum', writeNumber(sum), query, { name: 'calculator' }, {}, plain));
      }
      const base = baseOf(query);
      if (base !== null) found.push(answer('base', base, query, { name: 'calculator' }));
      const made = convert(query);
      if (made) {
        const value = `${writeNumber(made.value, 6)} ${made.unit}`;
        found.push(answer('unit', value, made.from, { name: 'refresh' }));
      }
      const time = timeOf(query, now(), zone);
      if (time) {
        const day = time.days === 0 ? '' : time.days > 0 ? ', the next day' : ', the day before';
        const detail = `${time.place.name}${day}`;
        found.push(
          answer(
            'time',
            writeClock(time.wall),
            detail,
            { name: 'clock' },
            {
              rows: [
                ['Date', writeDate(time.wall)],
                ['Zone', time.place.zone],
                ['From', time.from],
              ],
            },
          ),
        );
      }
      const days = daysOf(query, wallAt(now(), zone));
      if (days?.count !== undefined) {
        const value = `${days.count} ${days.count === 1 ? 'day' : 'days'}`;
        const until = writeDate(days.day ?? 0);
        found.push(answer('days', value, until, { name: 'calendar' }));
      } else if (days?.day !== undefined) {
        found.push(answer('day', writeDate(days.day), query, { name: 'calendar' }));
      }
      const colour = colourOf(query);
      if (colour) {
        const { hex, rgb, hsl, oklch } = colour;
        found.push({
          key: 'colour',
          score: 1,
          title: hex,
          detail: 'Colour',
          icon: { color: hex },
          actions: [
            { id: 'hex', label: 'Copy HEX', run: () => copy(hex) },
            { id: 'rgb', label: 'Copy RGB', run: () => copy(rgb) },
            { id: 'hsl', label: 'Copy HSL', run: () => copy(hsl) },
            { id: 'oklch', label: 'Copy OKLCH', run: () => copy(oklch) },
          ],
          preview: {
            title: hex,
            color: hex,
            rows: [
              ['HEX', hex],
              ['RGB', rgb],
              ['HSL', hsl],
              ['OKLCH', oklch],
            ],
          },
        });
      }
      return [
        ...found,
        ...signsOf(query, 5).map(({ sign, name, score }) => ({
          key: `sign:${sign}`,
          group: 'Characters',
          score,
          title: name,
          icon: { glyph: sign },
          actions: [{ id: 'copy', label: 'Copy', run: () => copy(sign) }] as const,
          preview: { title: name, large: sign },
        })),
      ];
    },
  };
}
