/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppInfo } from '@kgx/yuzu-host';
import type { DiskImage } from '@kgx/yuzu-host/memory';

const HOME = '/home/yuzu';
const PLACES = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'];

export const IMAGE: DiskImage = {
  time: Date.UTC(2026, 11, 24),
  entries: [
    { path: '/home', protected: true },
    { path: HOME, protected: true },
    ...PLACES.map((name) => ({ path: `${HOME}/${name}`, protected: true })),
    { path: `${HOME}/Documents/Budget 2026.txt`, data: 'Rent 900' },
    { path: `${HOME}/Documents/Letter.txt`, data: 'Dear Hana,' },
    { path: `${HOME}/Documents/Recipes/Yuzu Tea.txt`, data: 'One yuzu.' },
    { path: '/media', protected: true },
    { path: '/media/stick' },
  ],
};

const app = (id: string, name: string, opens: readonly string[]): AppInfo => ({
  id,
  name,
  opens,
  categories: [],
  system: true,
});
export const APPS = [
  app('notes', 'Notes', ['text/plain']),
  app('edit', 'Edit', ['text/*']),
  app('photos', 'Photos', ['image/*']),
];
