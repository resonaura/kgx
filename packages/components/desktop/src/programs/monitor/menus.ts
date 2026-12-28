/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { Message } from '../../locale/i18n.js';
import { COLUMNS, shownColumns, TAB_NAMES, TABS } from './model/columns.js';
import { ICONS, PERIODS, type IconMode, type Period } from './model/kept.js';
import { SCOPES, type Scope } from './model/rows.js';
import type { MonitorSession } from './session.js';

const RULE = 'separator' as const;

/** The words of a menu are those of the lists, and what shows it says them in its language. */
const said = (message: Message): Message => message;

const SCOPE_NAMES: Readonly<Record<Scope, Message>> = {
  all: 'All Processes',
  tree: 'All Processes, Hierarchically',
  mine: 'My Processes',
  active: 'Active Processes',
  inactive: 'Inactive Processes',
  windowed: 'Windowed Processes',
  gpu: 'GPU Processes',
};

const PERIOD_NAMES: Readonly<Record<Period, Message>> = {
  1000: 'Very Often (1 sec)',
  2000: 'Often (2 sec)',
  5000: 'Normally (5 sec)',
};

const ICON_NAMES: Readonly<Record<IconMode, Message>> = {
  icon: 'Show Application Icon',
  'cpu-usage': 'Show CPU Usage',
  'cpu-history': 'Show CPU History',
  network: 'Show Network Usage',
  disk: 'Show Disk Activity',
};

export function columnEntries(session: MonitorSession): readonly MenuEntry[] {
  const { tab, columns } = session.kept.state();
  const shown = new Set(shownColumns(tab, columns).map(({ id }) => id));
  return COLUMNS[tab].map(({ id, label }) => ({
    label,
    checked: shown.has(id),
    onSelect: () => session.setColumn(id, !shown.has(id)),
  }));
}

/** What can be done with the processes that are chosen. */
export function processEntries(session: MonitorSession): readonly MenuEntry[] {
  const rows = session.chosen();
  const [row] = rows;
  const none = row === undefined;
  const { reveal } = session.host;
  const path = row?.path ?? null;
  return [
    { label: said('Inspect'), disabled: none, onSelect: () => session.inspect() },
    RULE,
    { label: said('Quit Process…'), disabled: none, onSelect: () => session.askEnd() },
    RULE,
    {
      label: said('Sample Process'),
      disabled: rows.length !== 1,
      onSelect: () => void session.sample(),
    },
    ...(reveal
      ? [
          {
            label: said('Reveal Executable in Files'),
            disabled: path === null,
            onSelect: () => {
              if (path !== null) reveal(path);
            },
          },
        ]
      : []),
    { label: said('Copy PID'), disabled: none, onSelect: () => session.copyPid() },
    { label: said('Copy Process Info'), disabled: none, onSelect: () => session.copyInfo() },
  ];
}

export function moreEntries(session: MonitorSession): readonly MenuEntry[] {
  const count = session.view.state().chosen.pids.size;
  return [
    {
      label: said('Sample Process'),
      disabled: count !== 1,
      onSelect: () => void session.sample(),
    },
    {
      label: said('Open Files and Ports'),
      disabled: count !== 1,
      onSelect: () => session.inspect(undefined, 'open'),
    },
    {
      label: said('Copy Process Info'),
      disabled: count === 0,
      onSelect: () => session.copyInfo(),
    },
    RULE,
    { label: said('Run System Diagnostics'), onSelect: () => session.diagnose() },
  ];
}

export function monitorMenus(session: MonitorSession): readonly BarMenu[] {
  const { tab, scope, period, icon } = session.kept.state();
  const none = session.view.state().chosen.pids.size === 0;
  return [
    {
      id: 'edit',
      label: 'Edit',
      items: [
        {
          label: said('Copy Process Info'),
          shortcut: '⌘C',
          disabled: none,
          onSelect: () => session.copyInfo(),
        },
        RULE,
        { label: said('Find'), shortcut: '⌘F', onSelect: () => session.search() },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        ...SCOPES.map((one) => ({
          label: SCOPE_NAMES[one],
          checked: scope === one,
          onSelect: () => session.keep({ scope: one }),
        })),
        RULE,
        ...TABS.map((one, index) => ({
          label: TAB_NAMES[one],
          shortcut: `⌘${index + 1}`,
          checked: tab === one,
          onSelect: () => session.setTab(one),
        })),
        RULE,
        { label: said('Columns'), submenu: columnEntries(session) },
        {
          label: said('Update Frequency'),
          submenu: PERIODS.map((one) => ({
            label: PERIOD_NAMES[one],
            checked: period === one,
            onSelect: () => session.keep({ period: one }),
          })),
        },
        ...(session.host.liveIcon === true
          ? [
              {
                label: said('Dock Icon'),
                submenu: ICONS.map((one) => ({
                  label: ICON_NAMES[one],
                  checked: icon === one,
                  onSelect: () => session.keep({ icon: one }),
                })),
              },
            ]
          : []),
        RULE,
        {
          label: said('Inspect Process'),
          shortcut: '⌘I',
          disabled: none,
          onSelect: () => session.inspect(),
        },
        {
          label: said('Quit Process…'),
          shortcut: '⌥⌘Q',
          disabled: none,
          onSelect: () => session.askEnd(),
        },
        RULE,
        { label: said('CPU Usage'), onSelect: () => session.host.show({ kind: 'cpu-usage' }) },
        { label: said('CPU History'), onSelect: () => session.host.show({ kind: 'cpu-history' }) },
        { label: said('GPU History'), onSelect: () => session.host.show({ kind: 'gpu-history' }) },
      ],
    },
  ];
}
