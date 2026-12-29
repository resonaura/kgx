/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

type Source = NonNullable<KgxIconProps['icon']>;
const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** Signs of the program, drawn for it. */
export const SIGNS = {
  refresh: line('<path d="M19 12A7 7 0 1 1 16.6 6.7M17 3.4V7H13.4"/>'),
  export: line(
    '<path d="M12 14.4V3.8M8.2 7.4L12 3.6L15.8 7.4M8 10.6H6.8A1.6 1.6 0 0 0 5.2 12.2V18.6A1.6 1.6 0 0 0 6.8 20.2H17.2A1.6 1.6 0 0 0 18.8 18.6V12.2A1.6 1.6 0 0 0 17.2 10.6H16"/>',
  ),
  open: line('<path d="M7.4 10L12 14.6L16.6 10"/>'),
  closed: line('<path d="M10 7.4L14.6 12L10 16.6"/>'),
} as const;
