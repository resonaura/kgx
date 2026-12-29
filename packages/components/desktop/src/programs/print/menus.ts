/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { isOver, type Printer, type PrintJob } from '../../core/printing.js';
import type { PrintSession } from './session.js';

const RULE = 'separator' as const;

export function printerMenu(session: PrintSession, printer: Printer): readonly MenuEntry[] {
  const { port } = session;
  const show = (dialog: 'info' | 'settings' | 'remove') => () =>
    session.set({ chosen: printer.id, dialog });
  return [
    {
      label: printer.state === 'paused' ? 'Resume Printer' : 'Pause Printer',
      disabled: printer.state === 'offline',
      onSelect: () => session.togglePause(printer),
    },
    {
      label: 'Set as Default',
      checked: printer.standard,
      onSelect: () => session.attempt(() => port.setStandard(printer.id)),
    },
    RULE,
    { label: 'Show Printer Info', onSelect: show('info') },
    { label: 'Printer Settings…', onSelect: show('settings') },
    ...(port.remove
      ? [RULE, { label: 'Remove Printer…', destructive: true, onSelect: show('remove') } as const]
      : []),
  ];
}

export function jobMenu(session: PrintSession, job: PrintJob): readonly MenuEntry[] {
  const { port } = session;
  const over = isOver(job);
  return [
    {
      label: job.state === 'held' ? 'Resume' : 'Hold',
      disabled: over,
      onSelect: () => session.toggleHold(job),
    },
    {
      label: 'Print Again',
      disabled: !over || !job.again,
      onSelect: () => session.attempt(() => port.again(job.id)),
    },
    RULE,
    {
      label: over ? 'Remove from List' : 'Cancel Job',
      destructive: true,
      onSelect: () => session.attempt(() => port.cancel(job.id)),
    },
  ];
}

export function printMenus(session: PrintSession): readonly BarMenu[] {
  const { printer, job, port, host } = session;
  const { sidebar } = session.view.state();
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'Print File…',
          shortcut: '⌘O',
          disabled: !host.open || !printer,
          onSelect: () => session.attempt(() => session.choose()),
        },
        RULE,
        {
          label: 'Add Printer…',
          shortcut: '⌘N',
          disabled: !port.add,
          onSelect: () => session.set({ dialog: 'add' }),
        },
      ],
    },
    { id: 'printer', label: 'Printer', items: printer ? printerMenu(session, printer) : [] },
    { id: 'jobs', label: 'Jobs', items: job ? jobMenu(session, job) : [] },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          shortcut: '⌥⌘S',
          onSelect: () => session.set({ sidebar: !sidebar }),
        },
        {
          label: 'Refresh',
          shortcut: '⌘R',
          onSelect: () => session.attempt(() => port.refresh()),
        },
      ],
    },
  ];
}
