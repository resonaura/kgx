/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '@kgx/desktop';
import { linkTo } from '@kgx/desktop/data';
import { matchName } from '@kgx/shell';
import type { SearchHost } from '../host.js';
import type { SearchProvider } from '../provider.js';

/** What a person may look for in the settings: its name, its page and other words for it. */
const PLACES: readonly (readonly [title: string, page: string, ...words: string[]])[] = [
  ['Appearance', 'Appearance', 'look theme оформление вигляд'],
  ['Accent Colour', 'Appearance', 'color accent цвет колір'],
  ['Wallpaper', 'Appearance', 'background picture обои шпалери'],
  ['Icons', 'Appearance', 'icon tint clear значки іконки'],
  ['Window Material', 'Appearance', 'vibrancy sidebar glass'],
  ['Liquid Glass', 'Glass', 'blur transparency стекло скло'],
  ['Text Caret', 'Caret', 'cursor insertion каретка курсор'],
  ['Keyboard', 'Keyboard', 'клавиатура клавіатура'],
  ['Keyboard Shortcuts', 'Keyboard', 'hotkeys keys горячие клавиши'],
  ['Dock', 'Dock', 'док'],
  ['Dock Size and Magnification', 'Dock', 'tile zoom'],
  ['Hide the Dock', 'Dock', 'autohide'],
  ['Desktops & Windows', 'Windows', 'spaces окна вікна'],
  ['Window Tiling', 'Windows', 'tile gaps snap'],
  ['Notifications', 'Notifications', 'banners уведомления сповіщення'],
  ['Focus', 'Notifications', 'quiet do not disturb'],
  ['Search', 'Search', 'currency assistant поиск пошук ассистент асистент валюта курс'],
];

export const settings = (shell: DesktopShell, { open, appOf }: SearchHost): SearchProvider => ({
  id: 'settings',
  group: 'Settings',
  priority: 60,
  search: (query) => {
    const app = appOf('settings');
    if (!shell.ports.apps.state().installed.some(({ id }) => id === app)) return [];
    return PLACES.map(([title, page, ...words]) => ({
      key: title,
      // Settings itself comes before a page of it.
      score: matchName(query, title, words.join(' ').split(' ')) * 0.97,
      title,
      detail: 'Settings',
      icon: { app },
      actions: [
        { id: 'open', label: 'Open in Settings', run: () => open(app, [linkTo('page', page)]) },
      ],
    }));
  },
});
