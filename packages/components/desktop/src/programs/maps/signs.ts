/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PLACE_GLYPHS, type PlaceKind, type TurnKind } from '@kgx/maps';
import type { KgxIconProps } from '@kgx/ui';

type Sign = NonNullable<KgxIconProps['icon']>;
const line = (body: string, width = 1.8): Sign => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** The sign of a kind of place, as the map draws it, for a list. */
export function kindSign(kind: PlaceKind): Sign {
  const { fill, line: stroke } = PLACE_GLYPHS[kind];
  const body = [
    fill && `<path fill="currentColor" fill-rule="evenodd" d="${fill}"/>`,
    stroke &&
      `<path fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" d="${stroke}"/>`,
  ];
  return { body: body.filter(Boolean).join(''), width: 24, height: 24 };
}

/** Signs of the program, drawn for it. */
export const SIGNS = {
  here: line('<path d="M19.6 4.4L4.6 10.6L11.6 12.4L13.4 19.4Z"/>'),
  layers: line(
    '<path d="M4 6.6L9.2 4.4L14.8 6.6L20 4.4V17.4L14.8 19.6L9.2 17.4L4 19.6Z"/><path d="M9.2 4.4V17.4M14.8 6.6V19.6"/>',
  ),
  mountain: line(
    '<path d="M3 18.4L9 8L13 14.6L15.4 11L21 18.4Z"/><path d="M7.4 10.8L9 12.2L10.7 10.9"/>',
  ),
  way: line(
    '<path d="M12 3.4L20.6 12L12 20.6L3.4 12Z"/><path d="M9 14.2V12.2A1.4 1.4 0 0 1 10.4 10.8H15M13 8.7L15.1 10.8L13 12.9"/>',
  ),
  save: line('<path d="M7 4.4H17A1 1 0 0 1 18 5.4V19.8L12 15.6L6 19.8V5.4A1 1 0 0 1 7 4.4Z"/>'),
  saved: {
    body: '<path fill="currentColor" d="M7 3.6H17A1.8 1.8 0 0 1 18.8 5.4V21.2L12 16.5L5.2 21.2V5.4A1.8 1.8 0 0 1 7 3.6Z"/>',
    width: 24,
    height: 24,
  },
  swap: line('<path d="M8 19V5M4.8 8.2L8 5L11.2 8.2M16 5V19M12.8 15.8L16 19L19.2 15.8"/>'),
  clock: line('<circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12L15 13.8"/>'),
  drive: {
    body: '<path fill="currentColor" fill-rule="evenodd" d="M7.7 5H16.3A2 2 0 0 1 18.2 6.4L19.4 10.2A2.6 2.6 0 0 1 21 12.6V18.2A1 1 0 0 1 20 19.2H18.6A1 1 0 0 1 17.6 18.2V17.2H6.4V18.2A1 1 0 0 1 5.4 19.2H4A1 1 0 0 1 3 18.2V12.6A2.6 2.6 0 0 1 4.6 10.2L5.8 6.4A2 2 0 0 1 7.7 5ZM8 6.8A.6.6 0 0 0 7.4 7.2L6.5 10H17.5L16.6 7.2A.6.6 0 0 0 16 6.8ZM6.8 12.2A1.2 1.2 0 1 0 6.8 14.6A1.2 1.2 0 1 0 6.8 12.2ZM17.2 12.2A1.2 1.2 0 1 0 17.2 14.6A1.2 1.2 0 1 0 17.2 12.2Z"/>',
    width: 24,
    height: 24,
  },
  walk: line(
    '<circle cx="13" cy="4.6" r="1.3" fill="currentColor"/><path d="M12.6 8.6L11 14.4L14 17L15 21M11 14.4L9.6 17.6L7 21M12.6 8.6L9 10.2L8 13.2M12.6 8.6L15 11.4L17.6 12.2"/>',
    2,
  ),
  cycle: line(
    '<circle cx="5.8" cy="15.8" r="3.6"/><circle cx="18.2" cy="15.8" r="3.6"/><path d="M5.8 15.8L9.4 9.4H15.4L18.2 15.8M9.4 9.4L12 15.8L15.4 9.4M15.4 9.4L14.6 6.6H16.8M8 7.2H10.4"/>',
    1.7,
  ),
} as const satisfies Readonly<Record<string, Sign>>;

const HEAD = {
  up: 'M12 20V5M7.2 9.8L12 5L16.8 9.8',
  right: 'M7 20V12A3 3 0 0 1 10 9H18.6M14.2 4.6L18.6 9L14.2 13.4',
  slight: 'M9 20V13.6A3 3 0 0 1 9.9 11.5L16.4 5M10.8 5H16.4V10.6',
  sharp: 'M7 20V8.4A3 3 0 0 1 12.2 6.3L17.2 11.6M17.4 5.8V11.8H11.4',
  round: 'M8 20.4V9.4A4.2 4.2 0 0 1 16.4 9.4V17M12.4 13.2L16.4 17.2L20.4 13.2',
};
const turned = (path: string): Sign => line(`<path d="${path}"/>`, 2);
/** The same arrow to the other side. */
const mirrored = (path: string): Sign =>
  line(`<g transform="matrix(-1 0 0 1 24 0)"><path d="${path}"/></g>`, 2);

export const TURN_SIGNS: Readonly<Record<TurnKind, Sign>> = {
  depart: SIGNS.here,
  arrive: kindSign('place'),
  straight: turned(HEAD.up),
  merge: turned(HEAD.up),
  right: turned(HEAD.right),
  'slight-right': turned(HEAD.slight),
  'ramp-right': turned(HEAD.slight),
  'sharp-right': turned(HEAD.sharp),
  left: mirrored(HEAD.right),
  'slight-left': mirrored(HEAD.slight),
  'ramp-left': mirrored(HEAD.slight),
  'sharp-left': mirrored(HEAD.sharp),
  uturn: mirrored(HEAD.round),
  roundabout: line(
    '<circle cx="12" cy="9.6" r="4.4"/><path d="M12 14V21M15.2 6.5L19 3M15.4 2.8H19.2V6.6"/>',
    2,
  ),
};
