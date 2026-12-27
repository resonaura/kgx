/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { ClockSession } from './session.js';
import type { ClockTab } from './types.js';

const RULE = 'separator' as const;

const TAB_LABELS: readonly (readonly [ClockTab, string])[] = [
  ['world', 'World Clock'],
  ['alarms', 'Alarms'],
  ['stopwatch', 'Stopwatch'],
  ['timers', 'Timers'],
];

/** Menu bar commands for the Clock application. */
export function clockMenus(session: ClockSession): readonly BarMenu[] {
  const { tab } = session.view.state();
  const { stopwatch, use24Hour } = session.state.state();
  const hasElapsed = session.stopwatchElapsedMs() > 0;
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: tab === 'world' ? 'Add City…' : tab === 'alarms' ? 'New Alarm…' : 'New Timer',
          shortcut: '⌘N',
          disabled: tab === 'stopwatch',
          onSelect: () => session.triggerPrimaryAdd(),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        ...TAB_LABELS.map(([id, label], index) => ({
          label,
          shortcut: `⌘${index + 1}`,
          checked: tab === id,
          onSelect: () => session.setTab(id),
        })),
        RULE,
        {
          label: 'Digital Stopwatch',
          checked: stopwatch.displayMode === 'digital',
          onSelect: () => session.setStopwatchMode('digital'),
        },
        {
          label: 'Analog Stopwatch',
          checked: stopwatch.displayMode === 'analog',
          onSelect: () => session.setStopwatchMode('analog'),
        },
        RULE,
        {
          label: 'Use 24-Hour Time',
          checked: use24Hour,
          onSelect: () => session.setUse24Hour(!use24Hour),
        },
      ],
    },
    {
      id: 'controls',
      label: 'Controls',
      items: [
        {
          label: stopwatch.running ? 'Stop Stopwatch' : 'Start Stopwatch',
          shortcut: 'Space',
          onSelect: () => {
            session.setTab('stopwatch');
            session.toggleStopwatch();
          },
        },
        {
          label: 'Lap',
          shortcut: '⌘L',
          disabled: !stopwatch.running,
          onSelect: () => session.recordLap(),
        },
        {
          label: 'Reset Stopwatch',
          disabled: stopwatch.running || !hasElapsed,
          onSelect: () => session.resetStopwatch(),
        },
      ],
    },
  ];
}
