/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

export type Sign = NonNullable<KgxIconProps['icon']>;
const line = (body: string): Sign => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** Signs of the program, drawn for it. */
export const SIGNS = {
  add: line('<path d="M12 5.4V18.6M5.4 12H18.6"/>'),
  arrow: line('<path d="M19.6 4.4L4.6 10.6L11.6 12.4L13.4 19.4Z"/>'),
  map: line(
    '<path d="M4 6.6L9.2 4.4L14.8 6.6L20 4.4V17.4L14.8 19.6L9.2 17.4L4 19.6Z"/><path d="M9.2 4.4V17.4M14.8 6.6V19.6"/>',
  ),
  options: line('<path d="M6 12H6.1M12 12H12.1M18 12H18.1" stroke-width="2.8"/>'),
  car: {
    body: '<path fill="currentColor" fill-rule="evenodd" d="M7.7 5H16.3A2 2 0 0 1 18.2 6.4L19.4 10.2A2.6 2.6 0 0 1 21 12.6V18.2A1 1 0 0 1 20 19.2H18.6A1 1 0 0 1 17.6 18.2V17.2H6.4V18.2A1 1 0 0 1 5.4 19.2H4A1 1 0 0 1 3 18.2V12.6A2.6 2.6 0 0 1 4.6 10.2L5.8 6.4A2 2 0 0 1 7.7 5ZM8 6.8A.6.6 0 0 0 7.4 7.2L6.5 10H17.5L16.6 7.2A.6.6 0 0 0 16 6.8ZM6.8 12.2A1.2 1.2 0 1 0 6.8 14.6A1.2 1.2 0 1 0 6.8 12.2ZM17.2 12.2A1.2 1.2 0 1 0 17.2 14.6A1.2 1.2 0 1 0 17.2 12.2Z"/>',
    width: 24,
    height: 24,
  },
} as const satisfies Readonly<Record<string, Sign>>;
