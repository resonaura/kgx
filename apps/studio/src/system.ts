/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createWebAppHost } from '@kgx/app/web';
import { splitWishesConfig, WISHES } from '@kgx/desktop';
import { SAMPLE_MEDIA_SPECS, sampleMediaBytes } from '@kgx/desktop/programs';
import { GLIDE_PACK_MANIFEST } from '@kgx/ui';
import type { DiskSeed, FakeVolume } from '@kgx/yuzu-files';
import type { AppInfo } from '@kgx/yuzu-host';
import { createPageSystem, type DiskImage, type LocalSystem } from '@kgx/yuzu-host/web';

import { GUIDE_MD, MAIN_RS, SHADER_TS, WELCOME_RTF } from './samples.js';

const HOME = '/home/yuzu';
const FOLDERS = ['Desktop', 'Documents', 'Notes', 'Downloads', 'Music', 'Pictures', 'Videos'];
const TIME = Date.UTC(2026, 11, 20, 18, 30);
const INITIAL_CONFIG = splitWishesConfig({ ...WISHES, wallpaper: 'glide-ocean' });

const FILES: Readonly<Record<string, string>> = {
  'Desktop/To Do.txt': 'Water the yuzu\nCall the framer\nReturn the books\n',
  'Documents/Welcome.rtf': WELCOME_RTF,
  'Documents/Guide.md': GUIDE_MD,
  'Documents/Code/glass.ts': SHADER_TS,
  'Documents/Code/main.rs': MAIN_RS,
  'Documents/Code/settings.json':
    '{\n  "theme": "mizu",\n  "indent": 2,\n  "autoDetectLanguage": true\n}\n',
  'Documents/Budget 2026.txt': 'Rent 900\nFood 320\nBooks 45\nTrips 210\n',
  'Documents/Garden/Plants.txt': 'Yuzu, two pots\nMint\nThyme\n',
  'Documents/Garden/Spring.txt': 'Repot the yuzu in March.\n',
  'Documents/Letter.txt': 'Dear Hana,\n\nthe tree has its first fruit.\n',
  'Documents/Recipes/Rice.txt': 'One cup of rice, one and a quarter of water.\n',
  'Documents/Recipes/Soup.txt': 'Dashi, tofu, spring onion, a strip of yuzu peel.\n',
  'Documents/Recipes/Yuzu Tea.txt': 'One yuzu, sliced thinly.\nHoney.\nWater at 80 degrees.\n',
  'Downloads/Manual.txt': 'Hold the button for three seconds.\n',
};

/** What every new disk of the page has. Files that the person changed stay as they are. */
export const IMAGE: DiskImage = {
  time: TIME,
  entries: [
    { path: '/home', protected: true },
    { path: HOME, protected: true },
    ...FOLDERS.map((name) => ({ path: `${HOME}/${name}`, protected: true })),
    { path: `${HOME}/Music/Live` },
    { path: `${HOME}/Music/Studio` },
    { path: `${HOME}/Pictures/Holiday` },
    { path: `${HOME}/Pictures/Wallpapers` },
    { path: `${HOME}/.config`, protected: true },
    { path: `${HOME}/.config/yuzuos`, protected: true },
    {
      path: `${HOME}/.config/yuzuos/appearance.json`,
      data: `${JSON.stringify(INITIAL_CONFIG.appearance, null, 2)}\n`,
    },
    {
      path: `${HOME}/.config/yuzuos/wallpaper.json`,
      data: `${JSON.stringify(INITIAL_CONFIG.wallpaper, null, 2)}\n`,
    },
    {
      path: `${HOME}/.config/yuzuos/desktop.json`,
      data: `${JSON.stringify(INITIAL_CONFIG.desktop, null, 2)}\n`,
    },
    { path: `${HOME}/.local`, protected: true },
    { path: `${HOME}/.local/share`, protected: true },
    { path: `${HOME}/.local/share/yuzuos`, protected: true },
    { path: `${HOME}/.local/share/yuzuos/wallpapers` },
    { path: `${HOME}/.local/state`, protected: true },
    { path: `${HOME}/.local/state/yuzuos`, protected: true },
    { path: '/etc', protected: true },
    { path: '/etc/xdg', protected: true },
    { path: '/etc/xdg/yuzuos', protected: true },
    {
      path: '/etc/xdg/yuzuos/wallpaper.json',
      protected: true,
      data: `${JSON.stringify({ schemaVersion: 1, wallpaper: 'glide-ocean', wallpaperBehavior: 'automatic' }, null, 2)}\n`,
    },
    { path: '/usr', protected: true },
    { path: '/usr/share', protected: true },
    { path: '/usr/share/yuzuos', protected: true },
    { path: '/usr/share/yuzuos/wallpapers', protected: true },
    { path: '/usr/share/yuzuos/wallpapers/glide', protected: true },
    {
      path: '/usr/share/yuzuos/wallpapers/glide/wallpaper.json',
      protected: true,
      data: `${JSON.stringify(GLIDE_PACK_MANIFEST, null, 2)}\n`,
    },
    { path: '/media', protected: true },
    { path: '/media/Camera', protected: true },
    { path: '/media/Camera/Notes from the trip.txt', data: 'Day one: rain. Day two: sun.\n' },
    { path: '/media/Backup', protected: true },
    { path: '/media/Backup/Old letters.txt', data: 'The password was in this file all along.\n' },
    { path: '/media/Studio Share', protected: true },
    { path: '/media/Studio Share/Plan.md', data: '# Plan\n\n- Paint the wall\n- Hang the lamp\n' },
    ...Object.entries(FILES).map(([path, data]) => ({ path: `${HOME}/${path}`, data })),
    ...SAMPLE_MEDIA_SPECS.flatMap((spec) => {
      const data = sampleMediaBytes().get(spec.path);
      return data
        ? [{ path: `${HOME}/${spec.path}`, data, modified: TIME - spec.daysAgo * 86_400_000 }]
        : [];
    }),
  ],
};

/** The disks that a visitor of the page finds, beside that of the system. */
export const DISKS: readonly DiskSeed[] = [
  {
    id: 'camera',
    name: 'SD Card',
    bus: 'card',
    bytes: 32_000_000_000,
    scheme: 'dos',
    volumes: [
      {
        id: 'camera',
        name: 'Camera',
        format: 'exfat',
        bytes: 32_000_000_000,
        folder: '/media/Camera',
      },
    ],
  },
  {
    id: 'backup',
    name: 'Portable SSD',
    bus: 'usb',
    bytes: 128_000_000_000,
    volumes: [
      {
        id: 'backup',
        name: 'Backup',
        format: 'btrfs',
        bytes: 64_000_000_000,
        folder: '/media/Backup',
        password: 'yuzu',
      },
    ],
  },
];
export const SERVERS: readonly FakeVolume[] = [
  {
    id: 'smb://studio/share',
    name: 'Studio Share',
    kind: 'network',
    ejectable: true,
    address: 'smb://studio/share',
    folder: '/media/Studio Share',
  },
];

export const openSystem = (
  apps: readonly AppInfo[],
  launch: (app: string, files: readonly string[]) => void,
): LocalSystem =>
  createPageSystem({
    name: 'kgx.desktop.system.v1',
    image: IMAGE,
    home: HOME,
    apps,
    base: (app) => createWebAppHost({ appId: app }),
    launch,
  });
