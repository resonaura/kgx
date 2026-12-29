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
  camera: line(
    '<rect x="3" y="6.5" width="12.6" height="11" rx="3"/><path d="M15.6 10.6L20 8.2V15.8L15.6 13.4"/>',
  ),
  desk: line(
    '<path d="M3 17.5H21M6 17.5V13.2L8 8.6H16L18 13.2V17.5"/><path d="M12 3V5.6M9.8 4.8L12 6.6L14.2 4.8"/>',
  ),
  screen: line(
    '<rect x="3" y="4.5" width="18" height="12" rx="2.4"/><path d="M9 20H15"/><circle cx="11.4" cy="10" r="2.4"/><path d="M13.2 11.8L15 13.6"/>',
  ),
  hold: line(
    '<path d="M12 3V21M4.2 7.5L19.8 16.5M19.8 7.5L4.2 16.5M9.6 4.6L12 6.6L14.4 4.6M9.6 19.4L12 17.4L14.4 19.4"/>',
  ),
  take: line(
    '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="5" fill="currentColor"/>',
  ),
  light: line(
    '<path d="M8 3.4H16V6.4L14 10V19.4A1.2 1.2 0 0 1 12.8 20.6H11.2A1.2 1.2 0 0 1 10 19.4V10L8 6.4ZM8 6.4H16M12 12.4V14"/>',
  ),
  filters: line(
    '<circle cx="12" cy="12" r="8.4"/><path d="M12 3.6V20.4M12 7.4H18.9M12 12H20.4M12 16.6H18.9"/>',
  ),
  reader: line(
    '<rect x="4" y="3.6" width="16" height="16.8" rx="3"/><path d="M7.6 8H16.4M7.6 12H16.4M7.6 16H12.6"/>',
  ),
  aloud: line(
    '<path d="M4 9.6H7.2L11.6 5.8V18.2L7.2 14.4H4ZM14.8 9.2A4 4 0 0 1 14.8 14.8M17.4 6.6A7.6 7.6 0 0 1 17.4 17.4"/>',
  ),
  letters: line('<path d="M3.4 18L8.4 6L13.4 18M5.2 14H11.6M15 18L18 10.6L21 18M16 15.6H20"/>'),
} as const;
