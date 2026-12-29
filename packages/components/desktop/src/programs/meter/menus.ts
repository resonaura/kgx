/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import { FORMS, METER_SPACES, ZOOMS } from './color.js';
import { FORM_NAMES, SPACE_NAMES } from './names.js';
import type { MeterSession } from './session.js';

export function meterMenus(session: MeterSession): readonly BarMenu[] {
  const { space, form, zoom, location, live, above, clear, lockX, lockY } = session.view.state();
  const { screen, host } = session;
  const open = screen.state().access === 'open';
  const nothing = session.reading.state()?.color == null;
  return [
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'Display Values',
          submenu: FORMS.map((one) => ({
            label: FORM_NAMES[one],
            checked: one === form,
            disabled: space === 'lab',
            onSelect: () => session.set({ form: one }),
          })),
        },
        {
          label: 'Magnification',
          submenu: ZOOMS.toReversed().map((one) => ({
            label: `${one}×`,
            checked: one === zoom,
            onSelect: () => session.set({ zoom: one }),
          })),
        },
        {
          label: 'Show Mouse Location',
          checked: location,
          onSelect: () => session.set({ location: !location }),
        },
        {
          label: 'Update Continuously',
          checked: live,
          onSelect: () => session.set({ live: !live }),
        },
        'separator',
        {
          label: 'Lock Position',
          shortcut: '⌘L',
          checked: lockX !== null && lockY !== null,
          disabled: !open,
          onSelect: () => session.lock('both'),
        },
        {
          label: 'Lock X',
          shortcut: '⌘X',
          checked: lockX !== null,
          disabled: !open,
          onSelect: () => session.lock('x'),
        },
        {
          label: 'Lock Y',
          shortcut: '⌘Y',
          checked: lockY !== null,
          disabled: !open,
          onSelect: () => session.lock('y'),
        },
        'separator',
        ...(host.above
          ? [
              {
                label: 'Float on Top',
                checked: above,
                onSelect: () => session.set({ above: !above }),
              },
            ]
          : []),
        {
          label: 'Translucent Window',
          checked: clear,
          onSelect: () => session.set({ clear: !clear }),
        },
      ],
    },
    {
      id: 'color',
      label: 'Color',
      items: [
        ...METER_SPACES.map((one) => ({
          label: SPACE_NAMES[one],
          checked: one === space,
          onSelect: () => session.set({ space: one }),
        })),
        'separator' as const,
        ...(screen.pick
          ? [
              {
                label: 'Pick a Color from the Screen',
                onSelect: () => session.attempt(() => session.pick()),
              },
              'separator' as const,
            ]
          : []),
        {
          label: 'Copy Color as Text',
          shortcut: '⇧⌘C',
          disabled: nothing,
          onSelect: () => session.copyText(),
        },
        {
          label: 'Copy Color as Image',
          shortcut: '⌥⌘C',
          disabled: nothing || !host.copyPicture,
          onSelect: () => session.attempt(() => session.copyPicture()),
        },
      ],
    },
  ];
}
