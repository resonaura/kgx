/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

export type Source = NonNullable<KgxIconProps['icon']>;
const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** Signs of the program, drawn for it. */
export const SIGNS = {
  computer: line('<rect x="5" y="5.4" width="14" height="9.8" rx="1.8"/><path d="M3 18.4H21"/>'),
  browser: line(
    '<rect x="3.6" y="4.6" width="16.8" height="14.8" rx="2.8"/><path d="M3.8 9H20.2M6.6 6.8H6.7M9 6.8H9.1"/>',
  ),
  crash: line('<path d="M12 4.4L20.4 19H3.6ZM12 9.8V14M12 16.6H12.1"/>'),
  spin: line(
    '<circle cx="12" cy="12" r="8.2"/><path d="M12 12L17.8 6.2M12 12L6.2 17.8M12 12L6.2 6.2M12 12L17.8 17.8"/>',
  ),
  log: line(
    '<path d="M7.4 3.8H16.6A1.8 1.8 0 0 1 18.4 5.6V18.4A1.8 1.8 0 0 1 16.6 20.2H7.4A1.8 1.8 0 0 1 5.6 18.4V5.6A1.8 1.8 0 0 1 7.4 3.8ZM8.8 8.4H15.2M8.8 12H15.2M8.8 15.6H12.6"/>',
  ),
  diagnostic: line('<path d="M3.6 12.4H7.4L9.6 6.6L13.6 17.8L16 12.4H20.4"/>'),
  system: line(
    '<rect x="3.8" y="4.8" width="16.4" height="14.4" rx="2.6"/><path d="M7.4 9.2L10.2 12L7.4 14.8M12.4 14.8H16.4"/>',
  ),
  start: line('<path d="M8.6 5.8L18 12L8.6 18.2Z"/>'),
  pause: line('<path d="M9 6.4V17.6M15 6.4V17.6"/>'),
  clear: line('<circle cx="12" cy="12" r="8.2"/><path d="M6.4 6.4L17.6 17.6"/>'),
  now: line('<path d="M12 4.6V15.4M7.2 10.8L12 15.6L16.8 10.8M5.6 19.4H18.4"/>'),
  activities: line(
    '<path d="M9.4 6.4H19.4M12.4 12H19.4M12.4 17.6H19.4M5 6.4H5.1M8 12H8.1M8 17.6H8.1"/>',
  ),
  share: line(
    '<path d="M12 14.4V3.8M8.2 7.4L12 3.6L15.8 7.4M8 10.6H6.8A1.6 1.6 0 0 0 5.2 12.2V18.6A1.6 1.6 0 0 0 6.8 20.2H17.2A1.6 1.6 0 0 0 18.8 18.6V12.2A1.6 1.6 0 0 0 17.2 10.6H16"/>',
  ),
  close: line('<path d="M7 7L17 17M17 7L7 17"/>'),
} as const;
