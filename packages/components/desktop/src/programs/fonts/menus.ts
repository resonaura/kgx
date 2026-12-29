/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { FontsSession } from './session.js';
import { phrase } from '../../locale/phrase.js';

export function fontsMenus(session: FontsSession, onNewWindow?: () => void): readonly BarMenu[] {
  const view = session.view.state();
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        ...(onNewWindow ? [{ label: 'New Window', shortcut: '⌘N', onSelect: onNewWindow }] : []),
        {
          label: 'Install Font…',
          shortcut: '⌘O',
          onSelect: () => void session.installFromPicker(false),
        },
        {
          label: 'Install Custom Emoji Font…',
          onSelect: () => void session.installFromPicker(true),
        },
        'separator',
        {
          label: 'Reset System Fonts',
          onSelect: () => {
            void session.host
              .resetDefaults()
              .then(() => session.notify(phrase('Restored default system fonts.')));
          },
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'Specimen Grid',
          checked: view.layout === 'grid',
          onSelect: () => session.setLayout('grid'),
        },
        {
          label: 'List View',
          checked: view.layout === 'list',
          onSelect: () => session.setLayout('list'),
        },
        'separator',
        {
          label: 'All Fonts',
          checked: view.section === 'all',
          onSelect: () => session.setSection('all'),
        },
        {
          label: 'Emoji Studio',
          checked: view.section === 'emoji',
          onSelect: () => session.setSection('emoji'),
        },
        {
          label: 'Google Fonts Catalog',
          checked: view.section === 'google',
          onSelect: () => session.setSection('google'),
        },
      ],
    },
  ];
}
