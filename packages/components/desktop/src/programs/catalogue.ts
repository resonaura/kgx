/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppEntry } from '../core/ports.js';

export interface Program extends AppEntry {
  readonly title: string;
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
    name: 'Files',
    title: 'Documents',
    keywords: ['folder', 'documents'],
    width: 860,
    height: 480,
    ownTitle: 52,
    limits: { minWidth: 420, minHeight: 260 },
  },
  {
    id: 'editor',
    name: 'Editor',
    title: 'Editor',
    keywords: ['text', 'code', 'document', 'rtf', 'docx', 'doc', 'odt', 'markdown', 'textedit'],
    width: 920,
    height: 640,
    ownTitle: 52,
    limits: { minWidth: 540, minHeight: 380 },
  },
  {
    id: 'notes',
    name: 'Notes',
    title: 'Notes',
    keywords: ['text', 'write', 'checklist'],
    width: 1000,
    height: 640,
    ownTitle: 52,
    limits: { minWidth: 640, minHeight: 360 },
  },
  {
    id: 'viewer',
    name: 'Viewer',
    title: 'Viewer',
    keywords: ['preview', 'image', 'photo', 'pdf', 'video', 'edit', 'filters', 'grain', 'markup'],
    width: 1040,
    height: 680,
    ownTitle: 52,
    limits: { minWidth: 620, minHeight: 420 },
  },
  {
    id: 'photos',
    name: 'Photos',
    title: 'Library',
    keywords: ['pictures', 'images'],
    width: 600,
    height: 400,
    limits: { minWidth: 320, minHeight: 240 },
  },
  {
    id: 'clock',
    name: 'Clock',
    title: 'Clock',
    keywords: ['time', 'timer'],
    width: 340,
    height: 330,
    limits: { minWidth: 280, minHeight: 300 },
  },
  {
    id: 'weather',
    name: 'Weather',
    title: 'Weather',
    keywords: ['forecast', 'rain', 'temperature', 'wind', 'radar', 'climate', 'sky'],
    width: 1060,
    height: 700,
    ownTitle: 52,
    limits: { minWidth: 500, minHeight: 420 },
  },
  {
    id: 'calendar',
    name: 'Calendar',
    title: 'Calendar',
    keywords: ['date', 'day', 'agenda', 'events'],
    width: 860,
    height: 560,
    limits: { minWidth: 380, minHeight: 320 },
  },
  {
    id: 'calculator',
    name: 'Calculator',
    title: 'Calculator',
    keywords: ['numbers', 'sum'],
    width: 232,
    height: 316,
    // A window of one size cannot be snapped or tiled.
    limits: { minWidth: 232, minHeight: 316, maxWidth: 232, maxHeight: 316 },
  },
  {
    id: 'settings',
    name: 'Settings',
    title: 'Settings',
    keywords: ['preferences', 'wallpaper', 'icons', 'dock'],
    width: 700,
    height: 480,
    ownTitle: 48,
    limits: { minWidth: 420, minHeight: 300 },
  },
];
