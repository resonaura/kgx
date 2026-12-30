/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';
import type { Page } from './session.js';

type Source = NonNullable<KgxIconProps['icon']>;
const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});
const dot = (x: number, y: number, on: boolean): string =>
  `<circle cx="${x}" cy="${y}" r="${on ? 2.1 : 1.6}"${on ? ' fill="currentColor"' : ''}/>`;

export const PAGE_SIGNS: Readonly<Record<Page, Source>> = {
  general: 'settings',
  verbosity: line(
    '<path d="M7 4.5H17A3.5 3.5 0 0 1 20.5 8V12.5A3.5 3.5 0 0 1 17 16H11.5L7.5 19.5V16H7A3.5 3.5 0 0 1 3.5 12.5V8A3.5 3.5 0 0 1 7 4.5ZM8 8.7H16M8 11.9H13"/>',
  ),
  speech: 'mic',
  navigation: 'compass',
  web: 'globe',
  sound: 'volume-2',
  visuals: 'eye',
  commanders: 'keyboard',
  braille: line(
    [
      dot(8, 5.5, true),
      dot(16, 5.5, false),
      dot(8, 12, true),
      dot(16, 12, true),
      dot(8, 18.5, false),
      dot(16, 18.5, true),
    ].join(''),
  ),
  activities: 'layers',
};
