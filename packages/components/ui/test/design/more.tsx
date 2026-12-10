/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Corpus cases for the kit components outside the core contracts (slider, select, combobox,
 * segmented, tabs, menu, sheet, stepper, progress, toolbar, alert, sidebar).
 */

import type * as ReactNamespace from 'react';
import type * as Ui from '../../src/index.js';

export type MoreUi = Pick<
  typeof Ui,
  | 'Slider'
  | 'Select'
  | 'Combobox'
  | 'SegmentedControl'
  | 'TabBar'
  | 'ActionMenu'
  | 'Sheet'
  | 'Stepper'
  | 'Progress'
  | 'Toolbar'
  | 'ToolbarGroup'
  | 'AlertDialog'
  | 'SidebarProvider'
  | 'Sidebar'
  | 'SidebarMenu'
  | 'SidebarMenuItem'
  | 'SidebarMenuButton'
  | 'SidebarSeparator'
>;

type Element = ReactNamespace.ReactElement;

export function moreCases(
  React: typeof ReactNamespace,
  ui: MoreUi,
): Readonly<Record<string, () => Element>> {
  const h = React.createElement;
  const noop = () => undefined;
  const pick = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
  ];
  return {
    slider: () => h(ui.Slider, { id: 'sl', value: 40, onChange: noop, 'aria-label': 'Level' }),
    'select-closed': () => h(ui.Select, { id: 'se1', items: pick, value: 'a', onChange: noop }),
    'select-open': () => h(ui.Select, { id: 'se2', items: pick, value: 'b', defaultOpen: true }),
    'combobox-open': () => h(ui.Combobox, { id: 'cb', items: pick, defaultOpen: true }),
    segmented: () => h(ui.SegmentedControl, { id: 'sg', items: pick, value: 'a', onChange: noop }),
    tabs: () => h(ui.TabBar, { id: 'tb', items: pick, value: 'b', onChange: noop }),
    'menu-open': () =>
      h(ui.ActionMenu, {
        id: 'mn',
        defaultOpen: true,
        items: [{ label: 'Rename' }, 'separator', { label: 'Delete', destructive: true }],
      }),
    sheet: () => h(ui.Sheet, { id: 'sh', open: true, title: 'Details' }, 'Sheet body'),
    stepper: () => h(ui.Stepper, { id: 'st', value: 3, onChange: noop, 'aria-label': 'Count' }),
    progress: () => h(ui.Progress, { value: 60, 'aria-label': 'Upload' }),
    toolbar: () =>
      h(ui.Toolbar, {
        'aria-label': 'Rooms',
        items: [[{ label: 'Add', onSelect: noop }], 'spacer', [{ label: 'Edit', onSelect: noop }]],
      }),
    'toolbar-group': () => h(ui.ToolbarGroup, null, 'Group'),
    alert: () => h(ui.AlertDialog, { id: 'al', open: true, title: 'Delete scene?' }, 'Gone.'),
    sidebar: () =>
      h(
        ui.SidebarProvider,
        { defaultOpen: true },
        h(
          ui.Sidebar,
          { id: 'sb', collapsible: 'none' },
          h(
            ui.SidebarMenu,
            null,
            h(ui.SidebarMenuItem, null, h(ui.SidebarMenuButton, { isActive: true }, 'Home')),
            h(ui.SidebarMenuItem, null, h(ui.SidebarMenuButton, null, 'Rooms')),
          ),
          h(ui.SidebarSeparator, null),
        ),
      ),
  };
}
