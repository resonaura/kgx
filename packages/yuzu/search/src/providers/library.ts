/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  allOccurrences,
  DAY,
  dayOf,
  linkTo,
  ownZone,
  wallAt,
  type Occurrence,
} from '@kgx/desktop/data';
import { matchName } from '@kgx/shell';
import { whenIn } from '../answers/when.js';
import type { SearchHost } from '../host.js';
import type { Found, SearchProvider } from '../provider.js';
import { wordsIn } from '../words.js';
import { writeClock, writeDate } from './answers.js';

const MOST = 8;
/** How far from today events are sought. */
const FAR = 400 * DAY;

export const notes = ({
  notes: find,
  noteText,
  open,
  appOf,
  copy,
}: SearchHost): SearchProvider => ({
  id: 'note',
  group: 'Notes',
  priority: 70,
  takes: (query) => find !== undefined && query.length > 1,
  search: async (query) => {
    const found = (await find?.(query, MOST)) ?? [];
    return found.map(({ id, title, excerpt, edited, locked }, at): Found => ({
      key: id,
      // The store has sorted them; what it found in the text is worth less than a name.
      score: Math.max(matchName(query, title) * 0.95, 0.62 - at * 0.005),
      title: title || 'New Note',
      detail: locked ? 'Locked' : excerpt,
      icon: { app: appOf('notes') },
      actions: [
        { id: 'open', label: 'Open Note', run: () => open(appOf('notes'), [linkTo('note', id)]) },
        ...(locked || !noteText
          ? []
          : [
              {
                id: 'copy',
                label: 'Copy Text',
                run: async () => copy((await noteText(id)) ?? ''),
              },
            ]),
      ],
      preview: async () => ({
        title: title || 'New Note',
        detail: `Edited ${new Date(edited).toLocaleString()}`,
        text: locked ? 'This note is locked.' : ((await noteText?.(id)) ?? excerpt),
        marks: wordsIn(query),
      }),
    }));
  },
});

const NEXT =
  /^(?:next|следующ\p{L}+|наступн\p{L}+)(?:\s+(?:meeting|event|встреч\p{L}*|событ\p{L}*|зустріч|поді\p{L}*))?$/iu;

export const events = ({
  events: read,
  open,
  appOf,
  now = Date.now,
  zone = ownZone(),
}: SearchHost): SearchProvider => ({
  id: 'event',
  group: 'Calendar',
  priority: 65,
  takes: (query) => read !== undefined && query.length > 1,
  search: async (query) => {
    const all = (await read?.()) ?? [];
    const wall = wallAt(now(), zone);
    const asked = whenIn(query, wall);
    const day = asked && asked.rest === '' ? dayOf(asked.start) : null;
    const from = day ?? dayOf(wall) - (NEXT.test(query) ? 0 : FAR);
    const to = day === null ? dayOf(wall) + FAR : day + DAY;
    const next = NEXT.test(query);
    const app = appOf('calendar');
    const shown = (one: Occurrence, score: number): Found => {
      const { what, start, end, event, at } = one;
      const time = what.allDay ? 'All day' : `${writeClock(start)} – ${writeClock(end)}`;
      const near = Math.abs(start - wall) / FAR;
      return {
        key: `${event.id}\n${at}`,
        score: score - near * 0.02,
        title: what.title || 'New Event',
        detail: `${writeDate(start)}, ${time}`,
        icon: { app },
        actions: [
          {
            id: 'open',
            label: 'Open in Calendar',
            run: () => open(app, [linkTo('event', `${start}\n${event.id}\n${at}`)]),
          },
        ],
        preview: {
          title: what.title || 'New Event',
          detail: writeDate(start),
          ...(what.text === '' ? {} : { text: what.text }),
          rows: [
            ['Time', time],
            ...(what.place === '' ? [] : [['Place', what.place] as const]),
            ...(what.url === '' ? [] : [['Link', what.url] as const]),
          ],
        },
      };
    };
    const times = allOccurrences(all, from, to, zone);
    if (day !== null) return times.map((one) => shown(one, 0.95));
    if (next) {
      const first = times.find(({ start, what }) => start > wall && !what.allDay);
      return first ? [shown(first, 1)] : [];
    }
    // Of an event that repeats only the next time is shown, or the last one.
    const best = new Map<string, { readonly one: Occurrence; readonly score: number }>();
    for (const one of times) {
      const score = Math.max(
        matchName(query, one.what.title) * 0.95,
        matchName(query, one.what.place) * 0.7,
      );
      const known = best.get(one.event.id);
      if (score > 0.4 && (!known || known.one.end <= wall)) best.set(one.event.id, { one, score });
    }
    return [...best.values()].map(({ one, score }) => shown(one, score));
  },
});

const SIZES = ['bytes', 'KB', 'MB', 'GB', 'TB'] as const;
export function writeSize(size: number): string {
  const step = size < 1000 ? 0 : Math.min(4, Math.floor(Math.log10(size) / 3));
  return `${Number((size / 1000 ** step).toPrecision(3))} ${SIZES[step]}`;
}

export const files = ({ files: disk, copy }: SearchHost): SearchProvider => ({
  id: 'file',
  group: 'Files',
  priority: 30,
  takes: (query) => disk !== undefined && query.length > 1,
  search: async (query, signal) => {
    const found = (await disk?.search(query, MOST, signal)) ?? [];
    return found.map((file): Found => {
      const { path, name, kind, size, modified, excerpt } = file;
      const stem = name.replace(/(?<=.)\.[^.]+$/, '');
      const folder = path.slice(0, path.lastIndexOf('/')) || '/';
      return {
        key: path,
        score: Math.max(
          matchName(query, name) * 0.93,
          matchName(query, stem) * 0.93,
          excerpt === undefined ? 0.5 : 0.55,
        ),
        title: name,
        detail: excerpt ?? folder,
        icon: { name: kind === 'folder' ? 'folder' : 'file' },
        actions: [
          { id: 'open', label: 'Open', run: () => disk?.open(path) },
          { id: 'reveal', label: 'Show in Files', run: () => disk?.reveal(path) },
          { id: 'copy-path', label: 'Copy Path', run: () => copy(path) },
          ...(disk?.trash
            ? [
                {
                  id: 'trash',
                  label: 'Move to Trash',
                  destructive: true,
                  run: () => disk.trash?.(path),
                },
              ]
            : []),
        ],
        preview: async (stop) => ({
          title: name,
          detail: folder,
          marks: wordsIn(query),
          ...(await disk?.preview?.(file, stop)),
          rows: [
            ...(size === undefined ? [] : [['Size', writeSize(size)] as const]),
            ...(modified === undefined
              ? []
              : [['Changed', new Date(modified).toLocaleString()] as const]),
          ],
        }),
      };
    });
  },
});
