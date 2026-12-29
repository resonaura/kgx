/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

type Source = NonNullable<KgxIconProps['icon']>;

const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** Signs of the program, drawn for it. */
export const SIGNS = {
  flag: line('<path d="M6 20.4V4.4M6 5C9.4 3.2 13 7 18.4 5V13.4C13 15.4 9.4 11.6 6 13.4"/>'),
  flagged: {
    body: '<path fill="currentColor" d="M5 20.6V4.2A.9.9 0 0 1 6.8 3.8C10.2 2.6 13.4 6 18.3 4.2A.9.9 0 0 1 19.5 5V13.6A.9.9 0 0 1 18.9 14.4C13.8 16.2 10.3 13 6.8 14.2V20.6A.9.9 0 0 1 5 20.6Z"/>',
    width: 24,
    height: 24,
  },
  tray: line(
    '<path d="M4 13.4L6.4 6.4A2 2 0 0 1 8.3 5H15.7A2 2 0 0 1 17.6 6.4L20 13.4V17A2 2 0 0 1 18 19H6A2 2 0 0 1 4 17ZM4 13.4H8.6A3.4 3.4 0 0 0 15.4 13.4H20"/>',
  ),
  done: line('<path d="M5 12.8L9.8 17.4L19 7"/>'),
  columns: line(
    '<rect x="4" y="4.6" width="4.6" height="14.8" rx="1.4"/><rect x="10.4" y="4.6" width="4.6" height="10" rx="1.4"/><rect x="16.8" y="4.6" width="3.6" height="12.4" rx="1.4"/>',
  ),
  steps: line('<path d="M5 6H19M9.4 12H19M9.4 18H19M5 12H5.1M5 18H5.1"/>'),
  repeat: line(
    '<path d="M5 11V9.4A3 3 0 0 1 8 6.4H18.4L15.6 3.6M19 13V14.6A3 3 0 0 1 16 17.6H5.6L8.4 20.4"/>',
  ),
  spot: line(
    '<path d="M12 20.6C8.2 16.6 6 13.4 6 10.2A6 6 0 0 1 18 10.2C18 13.4 15.8 16.6 12 20.6Z"/><circle cx="12" cy="10.2" r="2.1"/>',
  ),
  smart: line(
    '<circle cx="12" cy="12" r="3"/><path d="M12 3.6V6M12 18V20.4M3.6 12H6M18 12H20.4M6.1 6.1L7.8 7.8M16.2 16.2L17.9 17.9M17.9 6.1L16.2 7.8M7.8 16.2L6.1 17.9"/>',
  ),
} as const;

/** What a list can have as its sign, beside any emoji. The names are saved with the lists. */
export const LIST_SIGNS: Readonly<Record<string, Source>> = {
  list: line('<path d="M9 6.4H19M9 12H19M9 17.6H19M5 6.4H5.1M5 12H5.1M5 17.6H5.1"/>'),
  'shopping-cart': line(
    '<path d="M3.6 4.6H5.6L7.8 15H17.6L19.8 7.6H6.3"/><circle cx="9" cy="18.8" r="1.2"/><circle cx="16.6" cy="18.8" r="1.2"/>',
  ),
  home: line('<path d="M4 11.4L12 4.6L20 11.4M6.2 9.8V19H17.8V9.8M10.2 19V14H13.8V19"/>'),
  work: line(
    '<rect x="4" y="8" width="16" height="11.4" rx="2.2"/><path d="M9 8V6.4A1.6 1.6 0 0 1 10.6 4.8H13.4A1.6 1.6 0 0 1 15 6.4V8M4 13H20"/>',
  ),
  book: line(
    '<path d="M12 7C9.8 5.4 7 5 4.4 5.4V17.8C7 17.4 9.8 17.8 12 19.4C14.2 17.8 17 17.4 19.6 17.8V5.4C17 5 14.2 5.4 12 7ZM12 7V19.4"/>',
  ),
  heart: line(
    '<path d="M12 19.6C7 16 4 13 4 9.6A4.1 4.1 0 0 1 8.1 5.4C9.8 5.4 11.2 6.3 12 7.8C12.8 6.3 14.2 5.4 15.9 5.4A4.1 4.1 0 0 1 20 9.6C20 13 17 16 12 19.6Z"/>',
  ),
  star: line(
    '<path d="M12 4L14.4 9.2L20 9.9L15.9 13.8L16.9 19.4L12 16.7L7.1 19.4L8.1 13.8L4 9.9L9.6 9.2Z"/>',
  ),
  gift: line(
    '<path d="M5.4 12V19.4H18.6V12M4 8.4H20V12H4ZM12 8.4V19.4M12 8.2C9.8 8.2 7.8 7.6 7.8 5.9S10.8 3.6 12 8.2C13.2 3.6 16.2 4.2 16.2 5.9S14.2 8.2 12 8.2Z"/>',
  ),
  leaf: line(
    '<path d="M5 19C5 10 10 5 19.4 5C19.4 14.4 14.6 18.4 8.2 16.4M5 19C7 14.6 10 12 13.6 10.4"/>',
  ),
  music: line(
    '<path d="M9 17V6L18.6 4.4V15.2"/><circle cx="6.8" cy="17" r="2.2"/><circle cx="16.4" cy="15.2" r="2.2"/>',
  ),
  tool: line(
    '<path d="M14.6 6.2A4.2 4.2 0 0 1 19.8 11.4L11 20A2.3 2.3 0 0 1 7.6 16.6L16.4 8M14.6 6.2L17.2 3.8M8 8.6L4.4 5"/>',
  ),
  coin: line(
    '<circle cx="12" cy="12" r="8"/><path d="M14.6 9.2C14 8.2 13 7.8 12 7.8C10.6 7.8 9.4 8.6 9.4 9.8C9.4 12.6 14.8 11.4 14.8 14.2C14.8 15.4 13.6 16.2 12 16.2C10.8 16.2 9.8 15.8 9.2 14.8M12 6.4V17.6"/>',
  ),
};
