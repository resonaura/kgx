/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { Line } from './log/book.js';
import { COLUMN_NAMES } from './names.js';
import { COLUMNS, type ConsoleSession } from './session.js';

const RULE = 'separator' as const;

export function lineMenu(session: ConsoleSession, line: Line): readonly MenuEntry[] {
  const { process, subsystem, category } = line;
  return [
    { label: 'Copy', shortcut: '⌘C', onSelect: () => session.copy(line) },
    RULE,
    { label: 'Filter by Process', onSelect: () => session.only('process', process) },
    {
      label: 'Filter by Subsystem',
      disabled: subsystem === '',
      onSelect: () => session.only('subsystem', subsystem),
    },
    {
      label: 'Filter by Category',
      disabled: category === '',
      onSelect: () => session.only('category', category),
    },
    RULE,
    { label: 'Hide Similar Messages', onSelect: () => session.hideSimilar(line) },
  ];
}

export function columnMenu(session: ConsoleSession): readonly MenuEntry[] {
  const { columns } = session.view.state();
  return COLUMNS.map((id) => ({
    label: COLUMN_NAMES[id],
    checked: columns.includes(id),
    onSelect: () =>
      session.set({
        columns: COLUMNS.filter((one) => (one === id) !== columns.includes(one)),
      }),
  }));
}

export function consoleMenus(session: ConsoleSession): readonly BarMenu[] {
  const look = session.view.state();
  const { line, report } = session;
  const { host, port } = session;
  const live = look.place === 'device';
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'Save As…',
          shortcut: '⌘S',
          disabled: !host.save || (!live && !report),
          onSelect: () => session.attempt(() => session.share()),
        },
        ...(host.reveal
          ? [
              {
                label: 'Show in Files',
                shortcut: '⌘R',
                disabled: !report?.path,
                onSelect: () => {
                  if (report?.path) host.reveal?.(report.path);
                },
              },
            ]
          : []),
        ...(port.remove
          ? [
              RULE,
              {
                label: 'Delete Report',
                disabled: !report || report.kind === 'system' || report.kind === 'log',
                destructive: true,
                onSelect: () => {
                  if (report) session.attempt(async () => port.remove?.(report));
                },
              } as const,
            ]
          : []),
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        {
          label: 'Copy',
          shortcut: '⌘C',
          disabled: !line,
          onSelect: () => {
            if (line) session.copy(line);
          },
        },
        { label: 'Clear', shortcut: '⌘K', disabled: !live, onSelect: () => session.clear() },
      ],
    },
    {
      id: 'action',
      label: 'logAction',
      items: [
        {
          label: look.running ? 'Pause Streaming' : 'Start Streaming',
          shortcut: '⌥⌘P',
          onSelect: () => session.toggle(),
        },
        {
          label: 'Now',
          checked: look.now,
          disabled: !live,
          onSelect: () => session.set({ now: !look.now }),
        },
        RULE,
        {
          label: 'Include Info Messages',
          checked: look.info,
          onSelect: () => session.want({ info: !look.info }),
        },
        {
          label: 'Include Debug Messages',
          checked: look.debug,
          onSelect: () => session.want({ debug: !look.debug }),
        },
        RULE,
        ...(line ? lineMenu(session, line).slice(2) : []),
        {
          label: 'Show Hidden Messages',
          disabled: look.hidden === 0,
          onSelect: () => session.showHidden(),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: look.sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          shortcut: '⌥⌘S',
          onSelect: () => session.set({ sidebar: !look.sidebar }),
        },
        {
          label: 'Show Activities',
          checked: look.activities,
          onSelect: () => session.want({ activities: !look.activities }),
        },
        { label: 'Columns', submenu: columnMenu(session) },
      ],
    },
  ];
}
