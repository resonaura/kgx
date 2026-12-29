/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

type Source = NonNullable<KgxIconProps['icon']>;

const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});
const solid = (path: string): Source => ({
  body: `<path fill="currentColor" d="${path}"/>`,
  width: 24,
  height: 24,
});
/** "15" within an arrow that goes round. */
const FIFTEEN =
  '<path stroke-width="1.5" d="M8.9 10.9L10.2 10V15.4M15.4 10H12.9L12.7 12.3C14.3 11.6 15.7 12.4 15.6 13.7C15.5 15.3 13.7 15.9 12.4 14.9"/>';

/** Signs of the program, drawn for it. */
export const SIGNS = {
  wave: line('<path d="M4 10.4V13.6M8 7V17M12 4V20M16 8V16M20 10.4V13.6"/>'),
  words: line(
    '<path d="M6.6 5H17.4A2.6 2.6 0 0 1 20 7.6V13.8A2.6 2.6 0 0 1 17.4 16.4H12.4L8.4 19.8V16.4H6.6A2.6 2.6 0 0 1 4 13.8V7.6A2.6 2.6 0 0 1 6.6 5Z"/><path d="M8 9H16M8 12.4H13"/>',
  ),
  options: line(
    '<path d="M4 7H13M19 7H20M4 17H5M11 17H20"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  ),
  back: line(`<path d="M9.4 4.6A8.6 8.6 0 1 1 4.9 8.3M9.6 2L9.4 4.7L12 5.6"/>${FIFTEEN}`),
  forward: line(`<path d="M14.6 4.6A8.6 8.6 0 1 0 19.1 8.3M14.4 2L14.6 4.7L12 5.6"/>${FIFTEEN}`),
  play: solid(
    'M7.2 4.6C7.2 3.5 8.4 2.9 9.3 3.4L20 10.6C20.9 11.2 20.9 12.8 20 13.4L9.3 20.6C8.4 21.1 7.2 20.5 7.2 19.4Z',
  ),
  pause: solid(
    'M7.6 4H9A1.4 1.4 0 0 1 10.4 5.4V18.6A1.4 1.4 0 0 1 9 20H7.6A1.4 1.4 0 0 1 6.2 18.6V5.4A1.4 1.4 0 0 1 7.6 4ZM15 4H16.4A1.4 1.4 0 0 1 17.8 5.4V18.6A1.4 1.4 0 0 1 16.4 20H15A1.4 1.4 0 0 1 13.6 18.6V5.4A1.4 1.4 0 0 1 15 4Z',
  ),
  star: line(
    '<path d="M12 4L14.4 9L19.8 9.7L15.8 13.5L16.8 18.9L12 16.3L7.2 18.9L8.2 13.5L4.2 9.7L9.6 9Z"/>',
  ),
  starred: solid(
    'M11.2 3.5A.9.9 0 0 1 12.8 3.5L15 8.2L20 8.9A.9.9 0 0 1 20.4 10.4L16.7 13.9L17.7 19A.9.9 0 0 1 16.3 19.9L12 17.4L7.7 19.9A.9.9 0 0 1 6.3 19L7.3 13.9L3.6 10.4A.9.9 0 0 1 4 8.9L9 8.2Z',
  ),
  edit: line(
    '<path d="M4 9V15M8 6V18M20 9V15M16 6V8M16 16V18"/><path d="M12 3V21"/><path d="M10.4 3H13.6M10.4 21H13.6"/>',
  ),
  select: line(
    '<path d="M7 5H5.6A1.6 1.6 0 0 0 4 6.6V17.4A1.6 1.6 0 0 0 5.6 19H7M17 5H18.4A1.6 1.6 0 0 1 20 6.6V17.4A1.6 1.6 0 0 1 18.4 19H17"/><path d="M9 10.6V13.4M12 8.6V15.4M15 10.6V13.4"/>',
  ),
  out: line('<path d="M12 3.6V14.4M8.4 7L12 3.4L15.6 7M8 10.6H6.6V20H17.4V10.6H16"/>'),
  bin: line(
    '<path d="M4.6 6.8H19.4M9.4 6.6V5A1.2 1.2 0 0 1 10.6 3.8H13.4A1.2 1.2 0 0 1 14.6 5V6.6M6.4 7L7.2 18.6A1.7 1.7 0 0 0 8.9 20.2H15.1A1.7 1.7 0 0 0 16.8 18.6L17.6 7M10.2 10.6V16.4M13.8 10.6V16.4"/>',
  ),
  folder: line(
    '<path d="M3.8 7.4A1.9 1.9 0 0 1 5.7 5.5H9.3L11.4 7.6H18.3A1.9 1.9 0 0 1 20.2 9.5V16.6A1.9 1.9 0 0 1 18.3 18.5H5.7A1.9 1.9 0 0 1 3.8 16.6Z"/>',
  ),
} as const;
