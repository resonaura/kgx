/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { LocatorSession } from './session.js';

export function locatorMenus(session: LocatorSession): readonly BarMenu[] {
  const s = session.state();
  return [
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'People',
          shortcut: '⌘1',
          checked: s.tab === 'people',
          onSelect: () => session.setTab('people'),
        },
        {
          label: 'Devices',
          shortcut: '⌘2',
          checked: s.tab === 'devices',
          onSelect: () => session.setTab('devices'),
        },
        {
          label: 'Items',
          shortcut: '⌘3',
          checked: s.tab === 'items',
          onSelect: () => session.setTab('items'),
        },
        {
          label: 'Me',
          shortcut: '⌘4',
          checked: s.tab === 'me',
          onSelect: () => session.setTab('me'),
        },
        'separator',
        {
          label: 'Explore',
          checked: s.mapStyle === 'explore',
          onSelect: () => session.setMapStyle('explore'),
        },
        {
          label: 'Satellite',
          checked: s.mapStyle === 'satellite',
          onSelect: () => session.setMapStyle('satellite'),
        },
        {
          label: 'Hybrid',
          checked: s.mapStyle === 'hybrid',
          onSelect: () => session.setMapStyle('hybrid'),
        },
        'separator',
        {
          label: '3D',
          shortcut: '⌘D',
          checked: s.map3d,
          onSelect: () => session.toggleMap3d(),
        },
        { label: 'Center on Me', onSelect: () => session.centerOnMe() },
        { label: 'Refresh', shortcut: '⌘R', onSelect: () => void session.manualRefresh() },
      ],
    },
  ];
}
