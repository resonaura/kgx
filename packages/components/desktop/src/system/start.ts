/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { savedApps } from '@kgx/spaces';
import type { DesktopShell } from '../core/shell.js';
import { followHolds } from '../gestures/holds.js';
import { startSight } from './sight-clock.js';

/** What of the settings goes on by itself while the shell runs. */
export function startSystem(shell: DesktopShell): () => void {
  const leave = [
    ...(shell.ports.studio ? [shell.ports.studio.start()] : []),
    ...(shell.ports.cast ? [shell.ports.cast.start()] : []),
    ...(shell.ports.windows.wishes ? [followHolds(shell, shell.ports.windows.wishes)] : []),
    startSight(
      { wishes: () => shell.calm().wishes, subscribe: shell.subscribeCalm },
      shell.ports.display,
    ),
  ];
  return () => {
    for (const stop of leave) stop();
  };
}

/** The programs that a new session begins with: those from last time and those of the person. */
export function firstApps(shell: DesktopShell): readonly string[] {
  const { desktop, wishes } = shell.state();
  const { installed } = shell.ports.apps.state();
  return [...new Set([...savedApps(desktop), ...wishes.desk.login])].filter((app) =>
    installed.some(({ id }) => id === app),
  );
}
