/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

type Source = NonNullable<KgxIconProps['icon']>;

const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});
const FRAME = '<rect x="3.5" y="5" width="17" height="14" rx="2.6"/>';

/** Signs of the parts of Photos, drawn for them. */
export const PHOTO_ICONS = {
  library: line(
    '<rect x="3.5" y="7.5" width="17" height="12.5" rx="2.6"/><path d="M6 4.6H18M4 17L8.6 12.6L12.4 16.2L15 13.8L20.2 18.2"/><circle cx="15.6" cy="11" r="1"/>',
  ),
  memories: line('<circle cx="12" cy="12" r="8.4"/><path d="M10.2 8.9L15 12L10.2 15.1Z"/>'),
  trips: line(
    '<rect x="4" y="7.6" width="16" height="12" rx="2.6"/><path d="M9 7.4V6A1.8 1.8 0 0 1 10.8 4.2H13.2A1.8 1.8 0 0 1 15 6V7.4M8 7.8V19.4M16 7.8V19.4"/>',
  ),
  heart: line(
    '<path d="M12 19.6C7 16 4 13 4 9.6A4.1 4.1 0 0 1 8.1 5.4C9.8 5.4 11.2 6.3 12 7.8C12.8 6.3 14.2 5.4 15.9 5.4A4.1 4.1 0 0 1 20 9.6C20 13 17 16 12 19.6Z"/>',
  ),
  hearted: {
    body: '<path fill="currentColor" d="M12 20.4C6.6 16.6 3.2 13.3 3.2 9.6A4.9 4.9 0 0 1 8.1 4.6C9.6 4.6 11 5.2 12 6.4C13 5.2 14.4 4.6 15.9 4.6A4.9 4.9 0 0 1 20.8 9.6C20.8 13.3 17.4 16.6 12 20.4Z"/>',
    width: 24,
    height: 24,
  },
  selfie: line(
    '<rect x="6" y="3.6" width="12" height="16.8" rx="2.8"/><circle cx="12" cy="10.2" r="2.2"/><path d="M8.4 16.6C8.9 14.8 10.3 14 12 14S15.1 14.8 15.6 16.6"/>',
  ),
  live: line(
    '<circle cx="12" cy="12" r="2.4"/><circle cx="12" cy="12" r="5.4"/><path d="M12 3.4V3.5M16.3 4.6L16.2 4.7M19.4 7.7L19.3 7.8M20.6 12H20.5M19.4 16.3L19.3 16.2M16.3 19.4L16.2 19.3M12 20.6V20.5M7.7 19.4L7.8 19.3M4.6 16.3L4.7 16.2M3.4 12H3.5M4.6 7.7L4.7 7.8M7.7 4.6L7.8 4.7"/>',
  ),
  portrait: line(
    '<path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4H17.5A2.5 2.5 0 0 1 20 6.5V8M20 16V17.5A2.5 2.5 0 0 1 17.5 20H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"/><circle cx="12" cy="10" r="2.4"/><path d="M7.8 16.4C8.4 14.6 10 13.8 12 13.8S15.6 14.6 16.2 16.4"/>',
  ),
  panorama: line(
    '<path d="M3.5 6.6C8.6 8.4 15.4 8.4 20.5 6.6V17.4C15.4 15.6 8.6 15.6 3.5 17.4ZM6.6 15.8L10 12L12.6 14.6L14.6 13L17.6 16"/>',
  ),
  screenshot: line(
    '<path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4H17.5A2.5 2.5 0 0 1 20 6.5V8M20 16V17.5A2.5 2.5 0 0 1 17.5 20H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"/><circle cx="12" cy="12" r="3.2"/>',
  ),
  recording: line(
    '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/>',
  ),
  album: line('<rect x="4" y="7" width="16" height="13" rx="2.6"/><path d="M6.6 4H17.4"/>'),
  smart: line(
    '<circle cx="12" cy="12" r="3"/><path d="M12 3.6V6M12 18V20.4M3.6 12H6M18 12H20.4M6.1 6.1L7.8 7.8M16.2 16.2L17.9 17.9M17.9 6.1L16.2 7.8M7.8 16.2L6.1 17.9"/>',
  ),
  squares: line(
    '<rect x="4" y="4" width="7" height="7" rx="1.4"/><rect x="13" y="4" width="7" height="7" rx="1.4"/><rect x="4" y="13" width="7" height="7" rx="1.4"/><rect x="13" y="13" width="7" height="7" rx="1.4"/>',
  ),
  shapes: line(
    '<rect x="3.6" y="4" width="9.4" height="7" rx="1.4"/><rect x="15" y="4" width="5.4" height="7" rx="1.4"/><rect x="3.6" y="13" width="5.4" height="7" rx="1.4"/><rect x="11" y="13" width="9.4" height="7" rx="1.4"/>',
  ),
  light: line(
    '<circle cx="12" cy="12" r="4"/><path d="M12 3.4V5M12 19V20.6M3.4 12H5M19 12H20.6M5.9 5.9L7 7M17 17L18.1 18.1M18.1 5.9L17 7M7 17L5.9 18.1"/>',
  ),
  color: line(
    '<circle cx="12" cy="8.8" r="4.8"/><circle cx="8.6" cy="14.6" r="4.8"/><circle cx="15.4" cy="14.6" r="4.8"/>',
  ),
  mono: {
    body: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="currentColor" d="M12 3.8A8.2 8.2 0 0 1 12 20.2Z"/>',
    width: 24,
    height: 24,
  },
  curves: line(
    '<rect x="4" y="4" width="16" height="16" rx="2.6"/><path d="M4.6 19.4C12 18 12 6 19.4 4.6"/>',
  ),
  levels: line(
    '<path d="M4 17.4L8 9L11.4 13.4L15 5.4L20 17.4ZM6.6 20.4H6.7M12 20.4H12.1M17.4 20.4H17.5"/>',
  ),
  definition: line('<path d="M12 4L20 18.6H4ZM12 4V18.6M12 9.6L16.4 18.4M12 14L14 18.4"/>'),
  selective: line(
    '<circle cx="12" cy="12" r="8.2"/><path d="M12 12V3.8M12 12L19.1 16.1M12 12L4.9 16.1"/>',
  ),
  noise: line(
    '<rect x="4" y="4" width="16" height="16" rx="2.6"/><path d="M8 8H8.1M12 9.6H12.1M16 8H16.1M9.4 13H9.5M14.4 12.8H14.5M8 16.4H8.1M12.4 16.4H12.5M16.4 16H16.5"/>',
  ),
  sharpen: line('<path d="M12 4.4L20 18.8H4Z"/><path d="M12 9.8V14M12 16.2V16.3"/>'),
  vignette: line(
    '<rect x="3.6" y="5" width="16.8" height="14" rx="2.6"/><ellipse cx="12" cy="12" rx="5.4" ry="4.2"/>',
  ),
  turn: line(
    '<rect x="7.6" y="9.4" width="11.6" height="11" rx="2.2"/><path d="M4.4 12V9A3.6 3.6 0 0 1 8 5.4H12.6M10.2 3L12.8 5.4L10.2 7.8"/>',
  ),
  crop: line(
    '<path d="M7 3.6V15.4A1.6 1.6 0 0 0 8.6 17H20.4M3.6 7H15.4A1.6 1.6 0 0 1 17 8.6V20.4"/>',
  ),
  compare: line(`${FRAME}<path d="M12 3V21M12 8.6H7M12 12H7M12 15.4H7"/>`),
  wand: line(
    '<path d="M5 19L14.4 9.6M12.6 7.8L16.2 11.4M18 3.6V6.4M16.6 5H19.4M9 4V6M8 5H10M19 14V16M18 15H20"/>',
  ),
  flip: line('<path d="M12 3.6V20.4M9 7L4 17H9ZM15 7L20 17H15Z"/>'),
  upright: line('<path d="M3.6 12H20.4M7 9L17 4V9ZM7 15L17 20V15Z"/>'),
  dropper: line(
    '<path d="M13.4 7.2L16.8 10.6M4.6 19.4L5.4 16.2L13 8.6L15.4 11L7.8 18.6ZM14.4 6.2L16 4.6A2.4 2.4 0 0 1 19.4 8L17.8 9.6"/>',
  ),
  brush: line(
    '<path d="M4.6 19.4C7.6 19.8 9.8 18.8 9.8 16.6A2.4 2.4 0 0 0 7.4 14.2C5.2 14.2 5.8 17.6 4.6 19.4ZM9.4 14.6L17.4 5A1.9 1.9 0 0 1 20 7.6L11.2 16"/>',
  ),
} as const satisfies Readonly<Record<string, Source>>;
