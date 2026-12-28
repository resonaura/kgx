/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { HostKeyEvent } from '@kgx/host';
import type { WeatherSession } from '../store.js';
import type { MapLayerKind, TempUnit, WeatherMode } from '../types.js';

const RULE = 'separator' as const;
const MODES: readonly (readonly [WeatherMode, string])[] = [
  ['temperature', 'Conditions'],
  ['precipitation', 'Precipitation'],
  ['wind', 'Wind'],
];
const LAYERS: readonly (readonly [MapLayerKind, string])[] = [
  ['radar', 'Radar'],
  ['wind', 'Wind'],
  ['temperature', 'Temperature'],
];
const UNITS: readonly (readonly [TempUnit | undefined, string])[] = [
  [undefined, 'System Setting'],
  ['c', 'Celsius'],
  ['f', 'Fahrenheit'],
];

/** The menus of the program in the bar of the screen. */
export function weatherMenus(session: WeatherSession): readonly BarMenu[] {
  const { locations, selectedId, mode, mapLayer, unit, sidebarOpen } = session.state.state();
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'Refresh Forecast',
          shortcut: '⌘R',
          onSelect: () => void session.refresh(selectedId, true),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: sidebarOpen ? 'Hide Locations' : 'Show Locations',
          shortcut: '⌃⌘S',
          onSelect: () => session.setSidebarOpen(!sidebarOpen),
        },
        RULE,
        ...MODES.map(([id, label]) => ({
          label,
          checked: mode === id,
          onSelect: () => session.setMode(id),
        })),
        RULE,
        {
          label: 'Map',
          submenu: LAYERS.map(([id, label]) => ({
            label,
            checked: mapLayer === id,
            onSelect: () => session.setMapLayer(id),
          })),
        },
        {
          label: 'Units',
          submenu: UNITS.map(([id, label]) => ({
            label,
            checked: unit === id,
            onSelect: () => session.setUnit(id),
          })),
        },
      ],
    },
    {
      id: 'locations',
      label: 'Locations',
      items: locations.map(({ id, name }, index) => ({
        label: name,
        checked: id === selectedId,
        ...(index < 9 ? { shortcut: `⌘${index + 1}` } : {}),
        onSelect: () => session.selectLocation(id),
      })),
    },
  ];
}

/** Tells whether the key was one of the program. */
export function pressWeatherKey(session: WeatherSession, event: HostKeyEvent): boolean {
  if (!event.metaKey && !event.ctrlKey) return false;
  const { locations, selectedId, sidebarOpen } = session.state.state();
  const key = event.key.toLowerCase();
  if (key === 's' && event.metaKey && event.ctrlKey) session.setSidebarOpen(!sidebarOpen);
  else if (event.shiftKey || event.altKey) return false;
  else if (key === 'r') void session.refresh(selectedId, true);
  else {
    const place = /^[1-9]$/.test(key) ? locations[Number(key) - 1] : undefined;
    if (!place) return false;
    session.selectLocation(place.id);
  }
  return true;
}
