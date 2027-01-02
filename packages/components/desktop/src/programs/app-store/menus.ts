/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import { STORE_APP_NAME } from '../../locale/programs/apps/app-store.js';
import type { AppStoreSession } from './session.js';

export function appStoreMenus(session: AppStoreSession): readonly BarMenu[] {
  return [
    {
      id: 'store',
      label: STORE_APP_NAME,
      items: [
        { label: 'Discover', shortcut: '⌘1', onSelect: () => session.setSection('discover') },
        { label: 'Create', shortcut: '⌘2', onSelect: () => session.setSection('create') },
        { label: 'Play', shortcut: '⌘3', onSelect: () => session.setSection('play') },
        { label: 'Updates', shortcut: '⌘4', onSelect: () => session.setSection('updates') },
        'separator',
        { label: 'Reload Page', shortcut: '⌘R', onSelect: () => void session.refresh() },
        {
          label: 'Run Windows .exe / .msi…',
          shortcut: '⇧⌘O',
          onSelect: () => void session.launchWindowsInstaller({}),
        },
      ],
    },
  ];
}
