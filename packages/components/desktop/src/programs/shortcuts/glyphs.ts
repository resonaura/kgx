/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { KgxIconProps } from '@kgx/ui';

export type Source = NonNullable<KgxIconProps['icon']>;
interface Drawn {
  readonly body: string;
  readonly width: number;
  readonly height: number;
}
const line = (body: string): Drawn => ({
  body: `<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</g>`,
  width: 24,
  height: 24,
});

/** What a shortcut and an action can have as their sign, drawn for them. The names are kept. */
export const GLYPHS = {
  spark: line('<path d="M12 3.6L14 10L20.4 12L14 14L12 20.4L10 14L3.6 12L10 10Z"/>'),
  bolt: line('<path d="M13.4 3.4L5.6 13.4H11.4L10.6 20.6L18.4 10.6H12.6Z"/>'),
  play: line('<path d="M8 5.4V18.6L18.6 12Z"/>'),
  branch: line('<path d="M6 4V20M6 13C6 9 18 12 18 6M15 8.4L18 5.4L21 8.4"/>'),
  repeat: line(
    '<path d="M5 11V9.4A3 3 0 0 1 8 6.4H18.4L15.6 3.6M19 13V14.6A3 3 0 0 1 16 17.6H5.6L8.4 20.4"/>',
  ),
  menu: line('<path d="M5 6.6H19M5 12H19M5 17.4H13"/>'),
  ask: line(
    '<path d="M4.6 5.4H19.4V16.4H11L7 19.8V16.4H4.6ZM8.6 11H8.7M12 11H12.1M15.4 11H15.5"/>',
  ),
  variable: line(
    '<path d="M7.6 4.6C5 7 5 17 7.6 19.4M16.4 4.6C19 7 19 17 16.4 19.4M9.6 9.6L14.4 14.4M14.4 9.6L9.6 14.4"/>',
  ),
  sum: line('<path d="M17.4 7.4V4.6H6.6L12.6 12L6.6 19.4H17.4V16.6"/>'),
  clock: line('<circle cx="12" cy="12" r="8.4"/><path d="M12 7.2V12L15.2 14"/>'),
  bell: line(
    '<path d="M6.4 16.4C7.4 15 7.4 13.4 7.4 10.6A4.6 4.6 0 0 1 16.6 10.6C16.6 13.4 16.6 15 17.6 16.4ZM10.2 19.2A2 2 0 0 0 13.8 19.2"/>',
  ),
  alert: line('<path d="M12 4.6L20.4 19H3.6ZM12 10V13.8M12 16.4H12.1"/>'),
  code: line('<path d="M8.4 7L3.6 12L8.4 17M15.6 7L20.4 12L15.6 17M13.4 5L10.6 19"/>'),
  terminal: line(
    '<rect x="3.6" y="5" width="16.8" height="14" rx="2.6"/><path d="M7.4 9.4L10 12L7.4 14.6M12.4 14.8H16"/>',
  ),
  stop: line('<rect x="6" y="6" width="12" height="12" rx="2.4"/>'),
  note: line('<path d="M5 4.6H19V14.4L14.4 19.4H5ZM14.4 19.4V14.4H19M8.4 8.6H15.6M8.4 12H12.6"/>'),
  text: line('<path d="M5.6 7V5.2H18.4V7M12 5.2V18.8M9.6 18.8H14.4"/>'),
  number: line('<path d="M9.4 4.6L7.4 19.4M16.6 4.6L14.6 19.4M5 9.4H19.6M4.4 14.6H19"/>'),
  list: line('<path d="M4.6 7H4.7M4.6 12H4.7M4.6 17H4.7M8.6 7H19.4M8.6 12H19.4M8.6 17H19.4"/>'),
  book: line(
    '<path d="M5 5.4A2 2 0 0 1 7 3.6H19V17H7A2 2 0 0 0 5 18.8ZM5 18.8A1.8 1.8 0 0 0 7 20.4H19V17"/>',
  ),
  moon: line('<path d="M19.4 14.4A8 8 0 1 1 9.6 4.6A6.4 6.4 0 0 0 19.4 14.4Z"/>'),
  sun: line(
    '<circle cx="12" cy="12" r="3.8"/><path d="M12 3.4V5.4M12 18.6V20.6M3.4 12H5.4M18.6 12H20.6M5.9 5.9L7.3 7.3M16.7 16.7L18.1 18.1M18.1 5.9L16.7 7.3M7.3 16.7L5.9 18.1"/>',
  ),
  sound: line(
    '<path d="M4.4 9.6V14.4H7.6L12 18.2V5.8L7.6 9.6ZM15.2 9.4A3.8 3.8 0 0 1 15.2 14.6M17.6 6.8A7.4 7.4 0 0 1 17.6 17.2"/>',
  ),
  focus: line(
    '<path d="M18.6 14.6A7.4 7.4 0 1 1 9.4 5.4A6 6 0 0 0 18.6 14.6ZM15 4.6H19.4L15 9.4H19.4"/>',
  ),
  lock: line(
    '<rect x="5.4" y="10.6" width="13.2" height="9.4" rx="2.4"/><path d="M8.4 10.4V7.8A3.6 3.6 0 0 1 15.6 7.8V10.4"/>',
  ),
  camera: line(
    '<path d="M4 8.4A1.8 1.8 0 0 1 5.8 6.6H7.8L9.2 4.6H14.8L16.2 6.6H18.2A1.8 1.8 0 0 1 20 8.4V17A1.8 1.8 0 0 1 18.2 18.8H5.8A1.8 1.8 0 0 1 4 17Z"/><circle cx="12" cy="12.4" r="3.4"/>',
  ),
  clipboard: line(
    '<path d="M8.6 5.4H6.4A1.4 1.4 0 0 0 5 6.8V19A1.4 1.4 0 0 0 6.4 20.4H17.6A1.4 1.4 0 0 0 19 19V6.8A1.4 1.4 0 0 0 17.6 5.4H15.4M9 3.6H15V7.2H9ZM8.6 12H15.4M8.6 15.8H13"/>',
  ),
  app: line(
    '<rect x="4.4" y="4.4" width="15.2" height="15.2" rx="4"/><path d="M9 12H15M12 9V15"/>',
  ),
  window: line(
    '<rect x="3.8" y="5" width="16.4" height="14" rx="2.6"/><path d="M12 5V19M3.8 9H12"/>',
  ),
  speaker: line(
    '<rect x="7" y="3.6" width="10" height="16.8" rx="2.4"/><circle cx="12" cy="14" r="2.8"/><path d="M12 7.4H12.1"/>',
  ),
  voice: line('<path d="M5 10.4V13.6M8.5 7.4V16.6M12 4.6V19.4M15.5 8V16M19 10.6V13.4"/>'),
  wifi: line(
    '<path d="M4 9.6A11.6 11.6 0 0 1 20 9.6M7 12.9A7.2 7.2 0 0 1 17 12.9M9.9 16.1A3 3 0 0 1 14.1 16.1M12 19H12.1"/>',
  ),
  bluetooth: line('<path d="M7.4 8L16.4 16L12 20.4V3.6L16.4 8L7.4 16"/>'),
  battery: line(
    '<rect x="3.6" y="7.6" width="14.8" height="8.8" rx="2.4"/><path d="M20.6 10.6V13.4M6.6 10.6V13.4M9.6 10.6V13.4"/>',
  ),
  check: line('<circle cx="12" cy="12" r="8.4"/><path d="M8.4 12.3L11 14.9L15.8 9.7"/>'),
  mail: line(
    '<rect x="3.8" y="5.8" width="16.4" height="12.4" rx="2.2"/><path d="M4.6 7.4L12 13.2L19.4 7.4"/>',
  ),
  mic: line(
    '<rect x="9.2" y="3.6" width="5.6" height="10.4" rx="2.8"/><path d="M6 11.4A6 6 0 0 0 18 11.4M12 17.4V20.4M9 20.4H15"/>',
  ),
  picture: line(
    '<rect x="3.8" y="4.8" width="16.4" height="14.4" rx="2.4"/><path d="M4.4 16.6L9 11.8L12.6 15.4L15.4 12.8L19.6 16.8"/><circle cx="15.2" cy="8.8" r="1.3"/>',
  ),
  chart: line('<path d="M4.4 16.4L9 11.2L12.8 14L19.6 6.4M15.4 6.2H19.8V10.6"/>'),
  print: line(
    '<path d="M7.4 8.6V4H16.6V8.6M7.4 16.4H5.8A1.8 1.8 0 0 1 4 14.6V10.4A1.8 1.8 0 0 1 5.8 8.6H18.2A1.8 1.8 0 0 1 20 10.4V14.6A1.8 1.8 0 0 1 18.2 16.4H16.6M7.4 13.6H16.6V20H7.4Z"/>',
  ),
  home: line('<path d="M4 11.2L12 4.2L20 11.2M6.2 9.6V19.4H17.8V9.6M10 19.2V14H14V19.2"/>'),
  globe: line(
    '<circle cx="12" cy="12" r="8.4"/><path d="M3.8 12H20.2M12 3.6C15.8 7.4 15.8 16.6 12 20.4C8.2 16.6 8.2 7.4 12 3.6"/>',
  ),
  file: line('<path d="M6.4 3.8H13.4L18 8.4V20.2H6.4ZM13.2 4V8.6H17.8"/>'),
  folder: line(
    '<path d="M3.8 7.4A1.8 1.8 0 0 1 5.6 5.6H9.4L11.4 7.8H18.4A1.8 1.8 0 0 1 20.2 9.6V16.8A1.8 1.8 0 0 1 18.4 18.6H5.6A1.8 1.8 0 0 1 3.8 16.8Z"/>',
  ),
  archive: line(
    '<rect x="4" y="4.6" width="16" height="4.4" rx="1.4"/><path d="M5.4 9V17.6A1.8 1.8 0 0 0 7.2 19.4H16.8A1.8 1.8 0 0 0 18.6 17.6V9M10 12.6H14"/>',
  ),
  calendar: line(
    '<rect x="4" y="5.4" width="16" height="14.4" rx="2.6"/><path d="M4.2 9.8H19.8M8.4 3.6V6.8M15.6 3.6V6.8"/>',
  ),
  heart: line(
    '<path d="M12 19.4C6 15 3.8 12 3.8 8.9A4.2 4.2 0 0 1 12 7.6A4.2 4.2 0 0 1 20.2 8.9C20.2 12 18 15 12 19.4Z"/>',
  ),
  star: line(
    '<path d="M12 3.8L14.5 9L20.2 9.8L16.1 13.8L17.1 19.5L12 16.8L6.9 19.5L7.9 13.8L3.8 9.8L9.5 9Z"/>',
  ),
  cup: line(
    '<path d="M5 9H16V14.6A4 4 0 0 1 12 18.6H9A4 4 0 0 1 5 14.6ZM16 10.4H17.4A2.4 2.4 0 0 1 17.4 15.2H16M8.4 3.8V6M12.4 3.8V6"/>',
  ),
  share: line('<path d="M12 14.4V4M8.4 7.4L12 3.8L15.6 7.4M8 10.6H5.8V20H18.2V10.6H16"/>'),
} as const satisfies Readonly<Record<string, Source>>;
export type Glyph = keyof typeof GLYPHS;
const NAMES = new Set<string>(Object.keys(GLYPHS));
export const isGlyph = (name: unknown): name is Glyph =>
  typeof name === 'string' && NAMES.has(name);
/** Those that a shortcut is offered. */
export const FACES: readonly Glyph[] = Object.keys(GLYPHS).filter(isGlyph);
