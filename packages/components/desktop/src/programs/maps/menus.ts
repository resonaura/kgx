/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MapsSession } from './session.js';

export function mapsMenus(session: MapsSession): readonly BarMenu[] {
  const { ground, depth, place, directions, recent } = session.state();
  return [
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'Explore',
          shortcut: '⌘1',
          checked: ground === 'standard',
          onSelect: () => session.setGround('standard'),
        },
        {
          label: 'Satellite',
          shortcut: '⌘2',
          checked: ground === 'satellite',
          onSelect: () => session.setGround('satellite'),
        },
        'separator',
        { label: '2D', checked: depth === '2d', onSelect: () => session.setDepth('2d') },
        {
          label: '3D',
          shortcut: '⌘D',
          checked: depth === '3d',
          onSelect: () => session.setDepth(depth === '3d' ? '2d' : '3d'),
        },
        {
          label: 'Terrain',
          checked: depth === 'terrain',
          onSelect: () => session.setDepth('terrain'),
        },
        ...(session.canLocate
          ? [
              'separator' as const,
              {
                label: 'Go to Current Location',
                shortcut: '⌘L',
                onSelect: () => void session.locate(),
              },
            ]
          : []),
      ],
    },
    {
      id: 'go',
      label: 'Go',
      items: [
        directions
          ? { label: 'End Directions', onSelect: () => session.closeDirections() }
          : {
              label: 'Directions',
              shortcut: '⌘R',
              onSelect: () => session.startDirections(),
            },
        ...(place && !directions
          ? [
              {
                label: session.isSaved(place) ? 'Remove from Saved Places' : 'Save Place',
                shortcut: '⌘S',
                onSelect: () => session.toggleSaved(place),
              },
            ]
          : []),
        'separator',
        {
          label: 'Clear Recents',
          disabled: recent.length === 0,
          onSelect: () => session.forgetRecent(),
        },
      ],
    },
  ];
}
