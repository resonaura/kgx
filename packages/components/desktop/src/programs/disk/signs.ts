/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';
import type { StorageFind } from '../../core/storage.js';

export type Source = NonNullable<KgxIconProps['icon']>;
const line = (body: string): Source => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** Signs of the program, drawn for it. */
export const SIGNS = {
  internal: line(
    '<rect x="3.4" y="7" width="17.2" height="10" rx="2.6"/><path d="M7 14H7.1M10 14H10.1M14.6 14H17.2"/>',
  ),
  external: line(
    '<rect x="6" y="3.6" width="12" height="13" rx="2.6"/><path d="M12 16.8V20.4M9.4 20.4H14.6M9.4 13H9.5M12 13H14.6"/>',
  ),
  card: line(
    '<path d="M7.4 3.6H14.2L18 7.4V18.4A2 2 0 0 1 16 20.4H8A2 2 0 0 1 6 18.4V5A1.4 1.4 0 0 1 7.4 3.6Z"/><path d="M9.4 7V9.6M12.2 7V9.6"/>',
  ),
  image: line(
    '<path d="M7.6 3.6H13.4L18.4 8.6V18.4A2 2 0 0 1 16.4 20.4H7.6A2 2 0 0 1 5.6 18.4V5.6A2 2 0 0 1 7.6 3.6Z"/><circle cx="12" cy="14" r="3"/><path d="M12 14H12.1"/>',
  ),
  volume: line(
    '<ellipse cx="12" cy="6.8" rx="7" ry="2.8"/><path d="M5 6.8V17.2C5 18.8 8.1 20 12 20S19 18.8 19 17.2V6.8M5 12C5 13.6 8.1 14.8 12 14.8S19 13.6 19 12"/>',
  ),
  container: line(
    '<rect x="4" y="4.4" width="16" height="15.2" rx="3"/><path d="M4 9.6H20M4 14.6H20"/>',
  ),
  aid: line(
    '<path d="M12 4.6V19.4M8.6 9.4H8.7M12 3.8L19 6.6V11.6C19 15.8 16.2 18.8 12 20.4C7.8 18.8 5 15.8 5 11.6V6.6ZM9 12H15"/>',
  ),
  parts: line('<circle cx="12" cy="12" r="8.2"/><path d="M12 3.8V12L18.6 16.8"/>'),
  erase: line(
    '<path d="M13.6 5.2L19.4 11A1.6 1.6 0 0 1 19.4 13.3L13.4 19.2H9L4.6 14.8A1.6 1.6 0 0 1 4.6 12.5L11.3 5.2A1.6 1.6 0 0 1 13.6 5.2ZM8.2 8.8L15.8 16.6M13.4 19.2H20"/>',
  ),
  restore: line('<path d="M4.8 12A7.3 7.3 0 1 0 7 6.8M4.6 4.2V8H8.4M12 8V12.2L14.8 14"/>'),
  eject: line('<path d="M12 5.4L18.6 13.4H5.4ZM5.6 18H18.4"/>'),
  open: line('<path d="M12 4.4V14M8 10.2L12 14.2L16 10.2M5.6 18.8H18.4"/>'),
  info: line('<circle cx="12" cy="12" r="8.4"/><path d="M12 11.2V16M12 8H12.1"/>'),
  view: line('<path d="M5 7H5.1M5 12H5.1M5 17H5.1M9 7H19M9 12H19M9 17H19"/>'),
  lock: line(
    '<rect x="6" y="10.8" width="12" height="8.6" rx="2.2"/><path d="M8.8 10.6V8.2A3.2 3.2 0 0 1 15.2 8.2V10.6"/>',
  ),
  plus: line('<path d="M12 6V18M6 12H18"/>'),
  minus: line('<path d="M6 12H18"/>'),
  done: line('<circle cx="12" cy="12" r="8.4"/><path d="M8.6 12.2L11 14.6L15.6 9.8"/>'),
  failed: line('<circle cx="12" cy="12" r="8.4"/><path d="M12 7.8V12.8M12 16H12.1"/>'),
  folded: line('<path d="M9.6 7L14.6 12L9.6 17"/>'),
  unfolded: line('<path d="M7 9.6L12 14.6L17 9.6"/>'),
} as const;

export const signOf = ({ disk, part, volume }: StorageFind): Source => {
  if (volume) return SIGNS.volume;
  if (part) return SIGNS.container;
  if (disk.place === 'image') return SIGNS.image;
  if (disk.bus === 'card') return SIGNS.card;
  return disk.place === 'internal' ? SIGNS.internal : SIGNS.external;
};
