/* SPDX-License-Identifier: Apache-2.0. */
import type { IconifyIconData } from '../types.js';

/** Humbleicons (MIT). */
export const HUMBLEICONS_ICONS: Readonly<Record<string, IconifyIconData>> = {
  check: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m5 14l4 4L19 8"/>',
    width: 24,
    height: 24,
  },
  minus: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M18 12H6"/>',
    width: 24,
    height: 24,
  },
  plus: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M12 19V5m7 7H5"/>',
    width: 24,
    height: 24,
  },
  close: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M6 18L18 6m0 12L6 6"/>',
    width: 24,
    height: 24,
  },
  'chevron-down': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="m5 10l7 7l7-7"/>',
    width: 24,
    height: 24,
  },
  'chevron-up': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m5 14l7-7l7 7"/>',
    width: 24,
    height: 24,
  },
  'chevron-left': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m14 5l-7 7l7 7"/>',
    width: 24,
    height: 24,
  },
  'chevron-right': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m10 5l7 7l-7 7"/>',
    width: 24,
    height: 24,
  },
  'chevrons-up-down': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 7L8 4m0 0L5 7m3-3v16m6-3l3 3m0 0l3-3m-3 3V4"/>',
    width: 24,
    height: 24,
  },
  'arrow-up': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 20V4m0 0l6 6m-6-6l-6 6"/>',
    width: 24,
    height: 24,
  },
  'arrow-down': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M12 4v16m-6-6l6 6l6-6"/>',
    width: 24,
    height: 24,
  },
  search: {
    body: '<g fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" d="m20 20l-6-6"/><path d="M15 9.5a5.5 5.5 0 1 1-11 0a5.5 5.5 0 0 1 11 0Z"/></g>',
    width: 24,
    height: 24,
  },
  info: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.5 10.5h2V18m0 0H15m-2.5 0H10m1.5-11V6h1v1z"/>',
    width: 24,
    height: 24,
  },
  success: {
    body: '<g fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="m8 13l2.5 2.5L16 10"/><path d="M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z"/></g>',
    width: 24,
    height: 24,
  },
  warning: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v4m0 3v.01M5.313 20h13.374c1.505 0 2.471-1.6 1.77-2.931L13.77 4.363c-.75-1.425-2.79-1.425-3.54 0L3.543 17.068C2.842 18.4 3.808 20 5.313 20"/>',
    width: 24,
    height: 24,
  },
  danger: {
    body: '<g fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z"/><path stroke-linecap="round" d="m9 15l6-6m0 6L9 9"/></g>',
    width: 24,
    height: 24,
  },
  star: {
    body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="m12 2l2.939 5.955l6.572.955l-4.756 4.635l1.123 6.545L12 17l-5.878 3.09l1.123-6.545L2.489 8.91l6.572-.955z"/>',
    width: 24,
    height: 24,
  },
  upload: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v9m0-9l3 3m-3-3l-3 3m8.5 2c1.519 0 2.5-1.231 2.5-2.75a2.75 2.75 0 0 0-2.016-2.65A5 5 0 0 0 8.37 8.108a3.5 3.5 0 0 0-1.87 6.746"/>',
    width: 24,
    height: 24,
  },
  file: {
    body: '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="M5 20V4a1 1 0 0 1 1-1h6.172a2 2 0 0 1 1.414.586l4.828 4.828A2 2 0 0 1 19 9.828V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M12 3v6a1 1 0 0 0 1 1h6"/></g>',
    width: 24,
    height: 24,
  },
  folder: {
    body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M3 18V6a2 2 0 0 1 2-2h4.539a2 2 0 0 1 1.562.75L12.2 6.126a1 1 0 0 0 .78.375H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    width: 24,
    height: 24,
  },
  menu: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>',
    width: 24,
    height: 24,
  },
  'external-link': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6H7a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5m-6 0l7.5-7.5M15 3h6v6"/>',
    width: 24,
    height: 24,
  },
  mic: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.5 10.5A5.5 5.5 0 0 1 12 16m0 0a5.5 5.5 0 0 1-5.5-5.5M12 16v4m-4 0h4m0 0h4m-4-7a2.5 2.5 0 0 1-2.5-2.5v-4a2.5 2.5 0 0 1 5 0v4A2.5 2.5 0 0 1 12 13"/>',
    width: 24,
    height: 24,
  },
  'volume-2': {
    body: '<g fill="none" stroke="currentColor" stroke-width="2"><path stroke-linejoin="round" d="M6 9H3v6h3l5 4V5z"/><path stroke-linecap="round" d="M18.5 5.5a9.19 9.19 0 0 1 0 13M15 8a5.657 5.657 0 0 1 0 8"/></g>',
    width: 24,
    height: 24,
  },
  play: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 17.259V6.741a1 1 0 0 1 1.504-.864l9.015 5.26a1 1 0 0 1 0 1.727l-9.015 5.259A1 1 0 0 1 7 17.259"/>',
    width: 24,
    height: 24,
  },
  pause: {
    body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M6 6h4v12H6zm8 0h4v12h-4z"/>',
    width: 24,
    height: 24,
  },
  stop: {
    body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/>',
    width: 24,
    height: 24,
  },
  copy: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 15.5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9.5a1 1 0 0 1 1 1v1m-6 14H19a1 1 0 0 0 1-1V9.5a1 1 0 0 0-1-1H9.5a1 1 0 0 0-1 1V19a1 1 0 0 0 1 1"/>',
    width: 24,
    height: 24,
  },
  trash: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h3M7 7H5m2 0l.463 12.038a1 1 0 0 0 1 .962h7.075a1 1 0 0 0 .999-.962L17 7m0 0h2m-2 0h-3m-4 0V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2m-4 0h4"/>',
    width: 24,
    height: 24,
  },
  sparkles: {
    body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M15 19c1.2-3.678 2.526-5.005 6-6c-3.474-.995-4.8-2.322-6-6c-1.2 3.678-2.526 5.005-6 6c3.474.995 4.8 2.322 6 6Zm-8-9c.6-1.84 1.263-2.503 3-3c-1.737-.497-2.4-1.16-3-3c-.6 1.84-1.263 2.503-3 3c1.737.497 2.4 1.16 3 3Zm1.5 10c.3-.92.631-1.251 1.5-1.5c-.869-.249-1.2-.58-1.5-1.5c-.3.92-.631 1.251-1.5 1.5c.869.249 1.2.58 1.5 1.5Z"/>',
    width: 24,
    height: 24,
  },
  bot: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 3v3m6-3v3m3 3h3m-3 6h3m-6 3v3m-6-3v3m-3-6H3m3-6H3m6.5 4.5v-3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1M7 18h10a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1"/>',
    width: 24,
    height: 24,
  },
  user: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M6 19v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1M15 8a3 3 0 1 1-6 0a3 3 0 0 1 6 0Z"/>',
    width: 24,
    height: 24,
  },
  wrench: {
    body: '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="M15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0Z"/><path d="M10.47 4.32c.602-1.306 2.458-1.306 3.06 0l.218.473a1.684 1.684 0 0 0 2.112.875l.49-.18c1.348-.498 2.66.814 2.162 2.163l-.18.489a1.684 1.684 0 0 0 .875 2.112l.474.218c1.305.602 1.305 2.458 0 3.06l-.474.218a1.684 1.684 0 0 0-.875 2.112l.18.49c.498 1.348-.814 2.66-2.163 2.162l-.489-.18a1.684 1.684 0 0 0-2.112.875l-.218.473c-.602 1.306-2.458 1.306-3.06 0l-.218-.473a1.684 1.684 0 0 0-2.112-.875l-.49.18c-1.348.498-2.66-.814-2.163-2.163l.181-.489a1.684 1.684 0 0 0-.875-2.112l-.474-.218c-1.305-.602-1.305-2.458 0-3.06l.474-.218a1.684 1.684 0 0 0 .875-2.112l-.18-.49c-.498-1.348.814-2.66 2.163-2.163l.489.181a1.684 1.684 0 0 0 2.112-.875l.218-.474Z"/></g>',
    width: 24,
    height: 24,
  },
  calendar: {
    body: '<g fill="none" stroke="currentColor" stroke-width="2"><path stroke-linejoin="round" d="M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v4H4z"/><path stroke-linecap="round" d="M8 6.5v-3m8 3v-3"/><path stroke-linejoin="round" d="M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></g>',
    width: 24,
    height: 24,
  },
  clock: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.5V12l3.5 2m5.5-2a9 9 0 1 1-18 0a9 9 0 0 1 18 0"/>',
    width: 24,
    height: 24,
  },
  sun: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M12 4.5V3m0 18v-1.5m9-7.5h-1.5m-15 0H3m14.303-5.303l1.061-1.061M5.636 18.364l1.06-1.06m11.668 1.06l-1.06-1.06M6.696 6.696l-1.06-1.06M16 12a4 4 0 1 1-8 0a4 4 0 0 1 8 0z"/>',
    width: 24,
    height: 24,
  },
  moon: {
    body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M20 14.12A7.78 7.78 0 0 1 9.88 4a7.782 7.782 0 0 0 2.9 15A7.78 7.78 0 0 0 20 14.12z"/>',
    width: 24,
    height: 24,
  },
  'more-horizontal': {
    body: '<g fill="currentColor"><rect width="4" height="4" x="3" y="10" rx="2"/><rect width="4" height="4" x="10" y="10" rx="2"/><rect width="4" height="4" x="17" y="10" rx="2"/></g>',
    width: 24,
    height: 24,
  },
  'trending-up': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12h2.558a2 2 0 0 0 1.898-1.367L10 3l4 18l2.544-7.633A2 2 0 0 1 18.442 12H21"/>',
    width: 24,
    height: 24,
  },
  'trending-down': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.5 17L13 9.5l-4 4l-6-6m13 10h4.95v-5"/>',
    width: 24,
    height: 24,
  },
  eye: {
    body: '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="M3 12c5.4-8 12.6-8 18 0c-5.4 8-12.6 8-18 0z"/><path d="M15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0z"/></g>',
    width: 24,
    height: 24,
  },
  'eye-off': {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m3 5l16 16M11.148 9.123a3 3 0 0 1 3.722 3.752M8.41 6.878C12.674 4.762 17.267 6.47 21 12c-1.027 1.521-2.119 2.753-3.251 3.696m-2.509 1.59C11.076 19.142 6.631 17.38 3 12c1.01-1.496 2.083-2.713 3.196-3.65"/>',
    width: 24,
    height: 24,
  },
  filter: {
    body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M20 4H4v2l6 6v8.5l4-2.5v-6l6-6z"/>',
    width: 24,
    height: 24,
  },
  refresh: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 20v-5h-5M4 4v5h5m10.938 2A8.001 8.001 0 0 0 5.07 8m-1.008 5a8.001 8.001 0 0 0 14.868 3"/>',
    width: 24,
    height: 24,
  },
  settings: {
    body: '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="M15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0Z"/><path d="M10.47 4.32c.602-1.306 2.458-1.306 3.06 0l.218.473a1.684 1.684 0 0 0 2.112.875l.49-.18c1.348-.498 2.66.814 2.162 2.163l-.18.489a1.684 1.684 0 0 0 .875 2.112l.474.218c1.305.602 1.305 2.458 0 3.06l-.474.218a1.684 1.684 0 0 0-.875 2.112l.18.49c.498 1.348-.814 2.66-2.163 2.162l-.489-.18a1.684 1.684 0 0 0-2.112.875l-.218.473c-.602 1.306-2.458 1.306-3.06 0l-.218-.473a1.684 1.684 0 0 0-2.112-.875l-.49.18c-1.348.498-2.66-.814-2.163-2.163l.181-.489a1.684 1.684 0 0 0-.875-2.112l-.474-.218c-1.305-.602-1.305-2.458 0-3.06l.474-.218a1.684 1.684 0 0 0 .875-2.112l-.18-.49c-.498-1.348.814-2.66 2.163-2.163l.489.181a1.684 1.684 0 0 0 2.112-.875l.218-.474Z"/></g>',
    width: 24,
    height: 24,
  },
  share: {
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v8.5M15 7l-3-3l-3 3m-4 5v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
    width: 24,
    height: 24,
  },
  link: {
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"><path d="m12 17l-1.5 1.5a3.536 3.536 0 0 1-5 0v0a3.536 3.536 0 0 1 0-5l3-3a3.536 3.536 0 0 1 5 0v0"/><path d="m12 7l1.5-1.5a3.536 3.536 0 0 1 5 0v0a3.536 3.536 0 0 1 0 5l-3 3a3.536 3.536 0 0 1-5 0v0"/></g>',
    width: 24,
    height: 24,
  },
};
