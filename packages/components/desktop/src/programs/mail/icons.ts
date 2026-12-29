/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';
import type { Category, Role } from './library/types.js';

export type Source = NonNullable<KgxIconProps['icon']>;

const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});
const solid = (path: string): Source => ({
  body: `<path fill="currentColor" fill-rule="evenodd" d="${path}"/>`,
  width: 24,
  height: 24,
});
const TRAY =
  'M3.8 13.4L6.2 6.6A2 2 0 0 1 8.1 5.2H15.9A2 2 0 0 1 17.8 6.6L20.2 13.4V16.8A2 2 0 0 1 18.2 18.8H5.8A2 2 0 0 1 3.8 16.8ZM3.8 13.4H8.4A3.6 3.6 0 0 0 15.6 13.4H20.2';
const SHEET =
  'M4 7.4A2 2 0 0 1 6 5.4H18A2 2 0 0 1 20 7.4V16.6A2 2 0 0 1 18 18.6H6A2 2 0 0 1 4 16.6Z';

/** Signs of the program, drawn for it. */
export const SIGNS = {
  inbox: line(`<path d="${TRAY}"/>`),
  trays: line(
    '<path d="M4 14.6L5.8 9.8A1.8 1.8 0 0 1 7.5 8.6H16.5A1.8 1.8 0 0 1 18.2 9.8L20 14.6V17.6A1.8 1.8 0 0 1 18.2 19.4H5.8A1.8 1.8 0 0 1 4 17.6ZM4 14.6H8.6A3.4 3.4 0 0 0 15.4 14.6H20M7 5H17"/>',
  ),
  star: line(
    '<path d="M12 4.4L14.3 9.3L19.6 9.9L15.6 13.5L16.8 18.8L12 16.1L7.2 18.8L8.4 13.5L4.4 9.9L9.7 9.3Z"/>',
  ),
  starred: solid(
    'M12 3.6A.8.8 0 0 1 12.7 4.1L14.8 8.6L19.8 9.2A.8.8 0 0 1 20.2 10.6L16.5 13.9L17.6 18.9A.8.8 0 0 1 16.4 19.7L12 17.1L7.6 19.7A.8.8 0 0 1 6.4 18.9L7.5 13.9L3.8 10.6A.8.8 0 0 1 4.2 9.2L9.2 8.6L11.3 4.1A.8.8 0 0 1 12 3.6Z',
  ),
  flag: line('<path d="M6 20.4V4.4M6 5C9.4 3.2 13 7 18.4 5V13.4C13 15.4 9.4 11.6 6 13.4"/>'),
  flagged: solid(
    'M5 20.6V4.2A.9.9 0 0 1 6.8 3.8C10.2 2.6 13.4 6 18.3 4.2A.9.9 0 0 1 19.5 5V13.6A.9.9 0 0 1 18.9 14.4C13.8 16.2 10.3 13 6.8 14.2V20.6A.9.9 0 0 1 5 20.6Z',
  ),
  draft: line(
    '<path d="M13.4 4.6H7.6A2 2 0 0 0 5.6 6.6V17.4A2 2 0 0 0 7.6 19.4H16.4A2 2 0 0 0 18.4 17.4V12M11 13.2L11.6 10.6L18 4.2L19.9 6.1L13.5 12.5Z"/>',
  ),
  sent: line('<path d="M20 4.4L3.8 11L10.4 13.6L13 20.2ZM10.4 13.6L14.4 9.6"/>'),
  later: line('<circle cx="12" cy="12" r="7.8"/><path d="M12 7.6V12.2L15 14"/>'),
  bell: line(
    '<path d="M5.4 16.6C6.8 15.2 7 13.4 7 10.6A5 5 0 0 1 17 10.6C17 13.4 17.2 15.2 18.6 16.6ZM10.2 19.4A2 2 0 0 0 13.8 19.4"/>',
  ),
  follow: line('<path d="M19 12A7 7 0 1 1 16.6 6.7M19 4.4V8.2H15.2M12 8.4V12.2L14.4 13.8"/>'),
  archive: line(
    '<path d="M4 5.4H20V9.2H4ZM5.4 9.2V17A1.8 1.8 0 0 0 7.2 18.8H16.8A1.8 1.8 0 0 0 18.6 17V9.2M10 12.6H14"/>',
  ),
  junk: line(
    '<path d="M8.8 4.4H15.2L19.6 8.8V15.2L15.2 19.6H8.8L4.4 15.2V8.8ZM9.4 9.4L14.6 14.6M14.6 9.4L9.4 14.6"/>',
  ),
  trash: line(
    '<path d="M4.8 7H19.2M9.4 7V5.4A1.2 1.2 0 0 1 10.6 4.2H13.4A1.2 1.2 0 0 1 14.6 5.4V7M6.6 7L7.4 18A1.8 1.8 0 0 0 9.2 19.7H14.8A1.8 1.8 0 0 0 16.6 18L17.4 7M10.2 10.6V16M13.8 10.6V16"/>',
  ),
  folder: line(
    '<path d="M4 8V7A1.8 1.8 0 0 1 5.8 5.2H9.4L11.4 7.4H18.2A1.8 1.8 0 0 1 20 9.2V17A1.8 1.8 0 0 1 18.2 18.8H5.8A1.8 1.8 0 0 1 4 17Z"/>',
  ),
  smart: line(
    '<circle cx="12" cy="12" r="3"/><path d="M12 3.6V6M12 18V20.4M3.6 12H6M18 12H20.4M6.1 6.1L7.8 7.8M16.2 16.2L17.9 17.9M17.9 6.1L16.2 7.8M7.8 16.2L6.1 17.9"/>',
  ),
  answer: line(
    '<path d="M10 5.6L4 11.4L10 17.2V13.6C14.6 13.4 17.6 14.8 20 18.4C19.6 13 16 9.4 10 9.2Z"/>',
  ),
  all: line(
    '<path d="M8 6.4L3 11.4L8 16.4M12.4 5.6L7 11.4L12.4 17.2V13.8C16.2 13.6 18.8 14.9 21 18.2C20.6 13 17.4 9.6 12.4 9.2Z"/>',
  ),
  forward: line(
    '<path d="M14 5.6L20 11.4L14 17.2V13.6C9.4 13.4 6.4 14.8 4 18.4C4.4 13 8 9.4 14 9.2Z"/>',
  ),
  clip: line(
    '<path d="M18.4 11.2L11.9 17.7A4 4 0 0 1 6.2 12L13 5.2A2.7 2.7 0 0 1 16.8 9L10.2 15.6A1.3 1.3 0 0 1 8.3 13.7L14.2 7.8"/>',
  ),
  write: line(
    '<path d="M12.4 5.2H7A2 2 0 0 0 5 7.2V17A2 2 0 0 0 7 19H16.8A2 2 0 0 0 18.8 17V11.6M10.2 13.8L10.8 11L17.6 4.2A1.3 1.3 0 0 1 19.8 6.4L13 13.2Z"/>',
  ),
  filter: line('<circle cx="12" cy="12" r="8"/><path d="M7.8 10H16.2M9.4 12.8H14.6M11 15.6H13"/>'),
  move: line(
    '<path d="M4 8V7A1.8 1.8 0 0 1 5.8 5.2H9.4L11.4 7.4H18.2A1.8 1.8 0 0 1 20 9.2V17A1.8 1.8 0 0 1 18.2 18.8H5.8A1.8 1.8 0 0 1 4 17V13M4 11.6H12M9.6 9.2L12 11.6L9.6 14"/>',
  ),
  shield: line(
    '<path d="M12 4L18.4 6.4V11.4C18.4 15.6 15.8 18.6 12 20C8.2 18.6 5.6 15.6 5.6 11.4V6.4ZM9.2 11.8L11.4 14L15 10"/>',
  ),
  person: line(
    '<circle cx="12" cy="8.4" r="3.6"/><path d="M5 19.2C5.6 15.6 8.2 13.8 12 13.8S18.4 15.6 19 19.2"/>',
  ),
  cart: line(
    '<path d="M3.8 5H5.8L8 15H17.4L19.6 7.8H6.5"/><circle cx="9.2" cy="18.6" r="1.1"/><circle cx="16.4" cy="18.6" r="1.1"/>',
  ),
  gear: line(
    '<circle cx="12" cy="12" r="3.1"/><path d="M10.6 4.2H13.4L13.9 6.6L15.8 7.7L18.1 6.9L19.5 9.3L17.7 10.9V13.1L19.5 14.7L18.1 17.1L15.8 16.3L13.9 17.4L13.4 19.8H10.6L10.1 17.4L8.2 16.3L5.9 17.1L4.5 14.7L6.3 13.1V10.9L4.5 9.3L5.9 6.9L8.2 7.7L10.1 6.6Z"/>',
  ),
  sign: line(
    '<path d="M3.8 15.4C7 13.4 10.6 8.2 9 6C7.4 4.4 5.8 9.6 7.4 13.4C8.6 16 10.8 14 11.8 12.2C11.6 14.6 13 15 14.4 13C14.8 14.8 16.4 14.8 18 13.8M4.6 19H19.4"/>',
  ),
  talk: line(
    '<path d="M4.4 7.4A2 2 0 0 1 6.4 5.4H17.6A2 2 0 0 1 19.6 7.4V13.8A2 2 0 0 1 17.6 15.8H11L7 19.2V15.8H6.4A2 2 0 0 1 4.4 13.8ZM8 9.2H16M8 12H13"/>',
  ),
  horn: line(
    '<path d="M4.6 10.2V13.4H7.4L16.8 17.4V6.2L7.4 10.2ZM8 13.4L9.2 18.4H11.4L10.4 14.6M19.4 10.2V13.4"/>',
  ),
  every: line(`<path d="${SHEET}M4.4 7L12 12.8L19.6 7"/>`),
  print: line(
    '<path d="M7.4 9V4.8H16.6V9M7.4 16H5.8A1.8 1.8 0 0 1 4 14.2V10.8A1.8 1.8 0 0 1 5.8 9H18.2A1.8 1.8 0 0 1 20 10.8V14.2A1.8 1.8 0 0 1 18.2 16H16.6M7.4 13.6H16.6V19.2H7.4Z"/>',
  ),
  larger: line('<path d="M4 18L8.8 6L13.6 18M5.6 14H12M15.6 12H20.4M18 9.6V14.4"/>'),
  smaller: line('<path d="M4 18L8.8 6L13.6 18M5.6 14H12M15.6 12H20.4"/>'),
  letters: line(
    '<path d="M4 18L8.8 6L13.6 18M5.6 14H12M20 12.4V18M20 15.2A2.7 2.8 0 1 1 14.7 15.2A2.7 2.8 0 0 1 20 15.2"/>',
  ),
  picture: line(
    '<path d="M4 7.2A2 2 0 0 1 6 5.2H18A2 2 0 0 1 20 7.2V16.8A2 2 0 0 1 18 18.8H6A2 2 0 0 1 4 16.8ZM4.4 16.6L9 12L12.6 15.6L15 13.4L19.6 17.4"/><circle cx="15.4" cy="9.2" r="1.3"/>',
  ),
  get: line(
    '<path d="M4.4 9.4L12 14.6L19.6 9.4M4.4 9.4V17A1.8 1.8 0 0 0 6.2 18.8H17.8A1.8 1.8 0 0 0 19.6 17V9.4L16.6 7.2M4.4 9.4L7.4 7.2M12 3.8V10M9.6 7.8L12 10.2L14.4 7.8"/>',
  ),
  read: line(
    '<path d="M4.4 9.4L12 4.4L19.6 9.4V17A1.8 1.8 0 0 1 17.8 18.8H6.2A1.8 1.8 0 0 1 4.4 17ZM4.4 9.4L12 14.6L19.6 9.4"/>',
  ),
} as const;

export const ROLE_SIGNS: Readonly<Record<Role, Source>> = {
  inbox: SIGNS.inbox,
  drafts: SIGNS.draft,
  sent: SIGNS.sent,
  junk: SIGNS.junk,
  trash: SIGNS.trash,
  archive: SIGNS.archive,
};
export const CATEGORY_SIGNS: Readonly<Record<Category | 'all', Source>> = {
  primary: SIGNS.person,
  transactions: SIGNS.cart,
  updates: SIGNS.talk,
  promotions: SIGNS.horn,
  all: SIGNS.every,
};
