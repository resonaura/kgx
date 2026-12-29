/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

type Source = NonNullable<KgxIconProps['icon']>;

const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** The sides of a box in four pieces with gaps between them. */
const FRAME =
  '<path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4H17.5A2.5 2.5 0 0 1 20 6.5V8M20 16V17.5A2.5 2.5 0 0 1 17.5 20H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16M11 4H13M20 11V13M13 20H11M4 13V11"/>';

/** Signs of the tools of markup, drawn for them. */
export const MARKUP_ICONS = {
  select: line('<path d="M6 4L18.5 10.2L13 12.4L10.4 18Z"/>'),
  'choose-rect': line(FRAME),
  'choose-oval': line(
    '<path d="M9.2 4.5A8 8 0 0 1 14.8 4.5M18.1 6.8A8 8 0 0 1 19.9 11M19.5 14.8A8 8 0 0 1 16.5 18.6M13 20A8 8 0 0 1 8.7 19.3M5.8 17.1A8 8 0 0 1 4.1 13.2M4.4 9.5A8 8 0 0 1 6.2 6.6"/>',
  ),
  lasso: line(
    '<path d="M8.4 15.6C5.8 14.7 4 13 4 10.8C4 7.4 7.6 5 12 5S20 7.4 20 10.8S16.4 16.4 12 16.4C11 16.4 10 16.2 9.2 15.9"/><circle cx="7.6" cy="16.4" r="1.9"/><path d="M7 18.2C6.8 19.6 5.8 20.4 4.6 20.6"/>',
  ),
  'smart-lasso': line(
    '<path d="M8.2 15.8C5.7 14.8 4 13.1 4 10.9C4 7.6 7.2 5.2 11.4 5M20 11C19.8 14.1 16.4 16.4 12 16.4C11 16.4 10 16.2 9.2 15.9"/><circle cx="7.6" cy="16.4" r="1.9"/><path d="M7 18.2C6.8 19.6 5.8 20.4 4.6 20.6M17.5 3.4L18.4 5.8L20.8 6.7L18.4 7.6L17.5 10L16.6 7.6L14.2 6.7L16.6 5.8Z"/>',
  ),
  alpha: line(
    '<path d="M5 19L14.2 9.8M12.4 8L16 11.6M17.8 3.2V6M20.8 6.2H18M15.6 5.2L14 3.6M19.4 9.8L18 8.4M9 4V6.4M7.8 5.2H10.2M19 14.6V17M17.8 15.8H20.2"/>',
  ),
  sketch: line(
    '<path d="M4 17.5C6.8 9 9.4 6 11 7.2C13 8.8 7.8 16.2 10 17.4C12 18.4 14 12.4 16 13C17.6 13.6 15.8 17 17.2 17.4C18.4 17.7 19.2 16.8 20 16"/>',
  ),
  pen: line('<path d="M5 19L6 15L15.8 5.2A2 2 0 0 1 18.8 8.2L9 18ZM14 7L17 10"/>'),
  shapes: line(
    '<path d="M9 14.5H5.5A1.5 1.5 0 0 1 4 13V5.5A1.5 1.5 0 0 1 5.5 4H13A1.5 1.5 0 0 1 14.5 5.5V9"/><circle cx="14.8" cy="14.8" r="5.2"/>',
  ),
  line: line('<path d="M5 19L19 5"/>'),
  arrow: line('<path d="M5 19L19 5M11 5H19V13"/>'),
  rect: line('<rect x="4" y="5.5" width="16" height="13" rx="2"/>'),
  ellipse: line('<ellipse cx="12" cy="12" rx="8.2" ry="6.8"/>'),
  callout: line(
    '<path d="M6 4.5H18A2 2 0 0 1 20 6.5V13.5A2 2 0 0 1 18 15.5H12L7.4 19.8V15.5H6A2 2 0 0 1 4 13.5V6.5A2 2 0 0 1 6 4.5Z"/>',
  ),
  loupe: line('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.4"/>'),
  text: line(
    '<rect x="3.8" y="4.8" width="16.4" height="14.4" rx="2.4"/><path d="M8.6 9.2V8.4H15.4V9.2M12 8.4V15.6M10.8 15.6H13.2"/>',
  ),
  highlighter: line(
    '<path d="M8 13.4L15.4 5.4A1.8 1.8 0 0 1 18 5.3L19 6.3A1.8 1.8 0 0 1 18.9 8.9L10.9 16.3L7.8 16.5ZM8 16.3L6.4 17.9M4 20H20"/>',
  ),
  redact: {
    body: '<path fill="currentColor" d="M5 9H19A1.6 1.6 0 0 1 20.6 10.6V13.4A1.6 1.6 0 0 1 19 15H5A1.6 1.6 0 0 1 3.4 13.4V10.6A1.6 1.6 0 0 1 5 9Z"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M5 5H15M5 19H12"/>',
    width: 24,
    height: 24,
  },
  note: line(
    '<path d="M6 4H18A2 2 0 0 1 20 6V13L13 20H6A2 2 0 0 1 4 18V6A2 2 0 0 1 6 4ZM20 13H15A2 2 0 0 0 13 15V20"/>',
  ),
  signature: line(
    '<path d="M4 15.4C7.6 13.4 11 8 9.6 5.4C8.4 3.6 6.6 7.4 7.8 11.2C8.8 14.4 11 14.6 12 12.4C12.6 11 13.6 11.2 13.6 12.6C13.6 14 15 13.8 15.8 12.8C16.6 11.8 17.4 13.6 20 12.6M4 19.4H20"/>',
  ),
  crop: line('<path d="M7.5 3.5V16.5H20.5M3.5 7.5H16.5V20.5"/>'),
  size: line(
    '<rect x="4" y="4" width="16" height="16" rx="2.4"/><path d="M8.4 15.6L15.6 8.4M11.8 8.4H15.6V12.2M8.4 11.8V15.6H12.2"/>',
  ),
  width: {
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round"><path stroke-width="1.2" d="M4 6H20"/><path stroke-width="2.4" d="M4 11.4H20"/><path stroke-width="4" d="M5 17.8H19"/></g>',
    width: 24,
    height: 24,
  },
  letters: {
    body: '<path fill="currentColor" d="M7.2 6H9.2L13.4 17H11.4L10.4 14.2H6L5 17H3ZM8.2 8.4L6.6 12.6H9.8ZM17.6 9C19.6 9 20.8 10 20.8 11.9V17H19.1V15.9C18.6 16.7 17.7 17.2 16.6 17.2C15 17.2 13.9 16.2 13.9 14.8C13.9 13.3 15 12.5 16.9 12.4L19 12.3V11.8C19 10.9 18.5 10.4 17.5 10.4C16.6 10.4 16 10.8 15.9 11.5H14.2C14.3 10 15.6 9 17.6 9ZM19 13.5L17.2 13.6C16.2 13.7 15.7 14.1 15.7 14.7C15.7 15.4 16.2 15.8 17 15.8C18.1 15.8 19 15 19 14Z"/>',
    width: 24,
    height: 24,
  },
} as const satisfies Readonly<Record<string, Source>>;
