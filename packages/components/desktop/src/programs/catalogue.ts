/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppEntry } from '../core/ports.js';

export interface Program extends AppEntry {
  readonly title: string;
  /** The kinds of files it opens, as `text/plain` or `image/*`. */
  readonly opens?: readonly string[];
  readonly width: number;
  readonly height: number;
  /** How high the title is that the program draws itself. The others leave it to the shell. */
  readonly ownTitle?: number;
  readonly limits?: {
    readonly minWidth: number;
    readonly minHeight: number;
    readonly maxWidth?: number;
    readonly maxHeight?: number;
  };
}

export const PROGRAMS: readonly Program[] = [
  {
    id: 'files',
    categories: ['System'],
    name: 'Files',
    title: 'Documents',
    keywords: ['folder', 'documents', 'файлы', 'папки', 'проводник', 'файли', 'провідник'],
    width: 860,
    height: 480,
    ownTitle: 52,
    limits: { minWidth: 420, minHeight: 260 },
  },
  {
    id: 'notes',
    categories: ['Office'],
    name: 'Notes',
    title: 'Notes',
    keywords: ['text', 'write', 'checklist', 'заметки', 'нотатки'],
    opens: ['text/plain', 'text/markdown'],
    width: 1000,
    height: 640,
    ownTitle: 52,
    limits: { minWidth: 640, minHeight: 360 },
  },
  {
    id: 'photos',
    categories: ['Graphics'],
    name: 'Photos',
    title: 'Library',
    keywords: ['pictures', 'images', 'фото', 'фотографии', 'картинки', 'фотографії'],
    opens: ['image/*'],
    width: 600,
    height: 400,
    limits: { minWidth: 320, minHeight: 240 },
  },
  {
    id: 'clock',
    categories: ['Utility'],
    name: 'Clock',
    title: 'Clock',
    keywords: ['time', 'timer', 'часы', 'таймер', 'годинник'],
    width: 340,
    height: 330,
    limits: { minWidth: 280, minHeight: 300 },
  },
  {
    id: 'calendar',
    categories: ['Office'],
    name: 'Calendar',
    title: 'Calendar',
    keywords: ['date', 'day', 'agenda', 'events', 'календарь', 'события', 'календар', 'події'],
    opens: ['text/calendar'],
    width: 860,
    height: 600,
    ownTitle: 52,
    limits: { minWidth: 620, minHeight: 380 },
  },
  {
    id: 'calculator',
    categories: ['Utility'],
    name: 'Calculator',
    title: 'Calculator',
    keywords: ['numbers', 'sum', 'калькулятор'],
    width: 232,
    height: 316,
    // A window of one size cannot be snapped or tiled.
    limits: { minWidth: 232, minHeight: 316, maxWidth: 232, maxHeight: 316 },
  },
  {
    id: 'terminal',
    categories: ['System'],
    name: 'Terminal',
    title: 'Terminal',
    keywords: ['console', 'shell', 'command', 'prompt', 'терминал', 'консоль', 'термінал'],
    width: 760,
    height: 480,
    ownTitle: 42,
    limits: { minWidth: 360, minHeight: 200 },
  },
  {
    id: 'settings',
    categories: ['Settings'],
    name: 'Settings',
    title: 'Settings',
    keywords: [
      'preferences',
      'wallpaper',
      'icons',
      'dock',
      'настройки',
      'параметры',
      'налаштування',
      'обои',
      'шпалери',
    ],
    width: 700,
    height: 480,
    ownTitle: 48,
    limits: { minWidth: 420, minHeight: 300 },
  },
];
