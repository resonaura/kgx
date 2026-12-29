/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';
import type { Printer } from '../../core/printing.js';

export type Source = NonNullable<KgxIconProps['icon']>;
const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** Signs of the program, drawn for it. */
export const SIGNS = {
  laser: line(
    '<path d="M7.4 8.6V4.6H16.6V8.6"/><rect x="3.8" y="8.6" width="16.4" height="7.6" rx="2.2"/><path d="M7.4 13.8H16.6V19.4H7.4ZM16.8 11.2H17"/>',
  ),
  inkjet: line(
    '<path d="M8 8V3.8H14L16 5.8V8"/><path d="M5.6 8H18.4L20.4 12.4V16.2A1.8 1.8 0 0 1 18.6 18H5.4A1.8 1.8 0 0 1 3.6 16.2V12.4ZM3.8 12.4H20.2"/><path d="M7.6 15.2H16.4L17.4 20.2H6.6Z"/>',
  ),
  browser: line(
    '<rect x="3.6" y="4.6" width="16.8" height="14.8" rx="2.8"/><path d="M3.8 9H20.2M6.6 6.8H6.7M9 6.8H9.1"/>',
  ),
  pause: line('<path d="M9 6.4V17.6M15 6.4V17.6"/>'),
  resume: line('<path d="M8.6 5.8L18 12L8.6 18.2Z"/>'),
  info: line('<circle cx="12" cy="12" r="8.4"/><path d="M12 11.2V16M12 8H12.1"/>'),
  settings: line(
    '<path d="M4.6 8H12M16.6 8H19.4M4.6 16H7.4M12 16H19.4"/><circle cx="14.3" cy="8" r="2.2"/><circle cx="9.7" cy="16" r="2.2"/>',
  ),
  test: line(
    '<path d="M7.6 3.8H13.4L18.4 8.8V18.2A2 2 0 0 1 16.4 20.2H7.6A2 2 0 0 1 5.6 18.2V5.8A2 2 0 0 1 7.6 3.8Z"/><path d="M9 14.2L11.2 16.4L15.2 12"/>',
  ),
  cancel: line('<path d="M7 7L17 17M17 7L7 17"/>'),
  again: line('<path d="M19.2 12A7.3 7.3 0 1 1 17 6.8M19.4 4.2V8H15.6"/>'),
  plus: line('<path d="M12 6V18M6 12H18"/>'),
  document: line(
    '<path d="M7.6 3.8H13.4L18.4 8.8V18.2A2 2 0 0 1 16.4 20.2H7.6A2 2 0 0 1 5.6 18.2V5.8A2 2 0 0 1 7.6 3.8ZM13.2 4V9H18.2"/>',
  ),
} as const;

export const printerSign = ({ kind }: Pick<Printer, 'kind'>): Source => SIGNS[kind];
