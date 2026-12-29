/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

export type Source = NonNullable<KgxIconProps['icon']>;
const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** Signs of the program, drawn for it. */
export const SIGNS = {
  news: line(
    '<path d="M4 6.4A1.4 1.4 0 0 1 5.4 5H15.6A1.4 1.4 0 0 1 17 6.4V17A2 2 0 0 0 19 19H6A2 2 0 0 1 4 17ZM17 9H18.6A1.4 1.4 0 0 1 20 10.4V18A1 1 0 0 1 19 19"/><path d="M7.4 8.6H13.6M7.4 12H13.6M7.4 15.4H11"/>',
  ),
  again: line('<path d="M19.4 12A7.4 7.4 0 1 1 17 6.5M19.6 3.8V7.6H15.8"/>'),
  list: line('<path d="M4.4 7H4.5M4.4 12H4.5M4.4 17H4.5M8.4 7H19.6M8.4 12H19.6M8.4 17H19.6"/>'),
  options: line('<path d="M6 12H6.1M12 12H12.1M18 12H18.1" stroke-width="2.8"/>'),
  down: line('<path d="M8 10.4L12 14.4L16 10.4"/>'),
  up: line('<path d="M8 14L12 10L16 14"/>'),
  added: line('<circle cx="12" cy="12" r="8.6"/><path d="M8.4 12.2L11 14.8L15.8 9.6"/>'),
  add: line('<circle cx="12" cy="12" r="8.6"/><path d="M12 8.2V15.8M8.2 12H15.8"/>'),
  bin: line(
    '<path d="M4.6 6.8H19.4M9.4 6.6V5A1.2 1.2 0 0 1 10.6 3.8H13.4A1.2 1.2 0 0 1 14.6 5V6.6M6.4 7L7.2 18.6A1.7 1.7 0 0 0 8.9 20.2H15.1A1.7 1.7 0 0 0 16.8 18.6L17.6 7"/>',
  ),
} as const;
