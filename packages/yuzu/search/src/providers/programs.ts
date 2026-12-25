/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell, SearchAction } from '@kgx/desktop';
import { matchName } from '@kgx/shell';
import { focusWindow } from '@kgx/spaces';
import type { SearchHost } from '../host.js';
import type { SearchProvider } from '../provider.js';

export const programs = (
  shell: DesktopShell,
  { copy, pathOf, files }: SearchHost,
): SearchProvider => ({
  id: 'app',
  group: 'Applications',
  priority: 100,
  search: (query) => {
    const { apps } = shell.ports;
    const { installed, running } = apps.state();
    return installed.map(({ id, name, keywords = [], categories = [], removable }) => {
      const runs = running.includes(id);
      const path = pathOf?.(id);
      const more: readonly SearchAction[] = [
        ...(path !== undefined && files
          ? [{ id: 'reveal', label: 'Show in Files', run: () => files.reveal(path) }]
          : []),
        ...(path !== undefined
          ? [{ id: 'copy-path', label: 'Copy Path', run: () => copy(path) }]
          : []),
        ...(runs && id !== apps.desktopApp
          ? [{ id: 'quit', label: 'Quit', run: () => apps.quit(id) }]
          : []),
        ...(removable && apps.remove
          ? [{ id: 'remove', label: 'Remove…', destructive: true, run: () => apps.remove?.(id) }]
          : []),
      ];
      return {
        key: id,
        score: matchName(query, name, keywords),
        title: name,
        detail: runs ? 'Application, open' : 'Application',
        icon: { app: id },
        actions: [{ id: 'open', label: 'Open', run: () => shell.open(id) }, ...more],
        preview: {
          title: name,
          detail: 'Application',
          rows: [
            ...(categories.length > 0 ? [['Kind', categories.join(', ')] as const] : []),
            ['State', runs ? 'Open' : 'Not open'] as const,
            ...(path === undefined ? [] : [['Where', path] as const]),
          ],
        },
      };
    });
  },
});

export const windows = (shell: DesktopShell): SearchProvider => ({
  id: 'window',
  group: 'Windows',
  priority: 40,
  search: (query) => {
    const names = new Map(shell.ports.apps.state().installed.map(({ id, name }) => [id, name]));
    return Object.values(shell.state().desktop.windows).map(({ id, title, app }) => {
      const name = names.get(app) ?? app;
      return {
        key: String(id),
        // The program itself says it better than its window.
        score: title === '' || title === name ? 0 : matchName(query, title) * 0.95,
        title,
        detail: name,
        icon: { app },
        actions: [
          {
            id: 'show',
            label: 'Show Window',
            run: () => shell.act((desktop) => focusWindow(desktop, id)),
          },
          { id: 'close', label: 'Close Window', run: () => shell.ports.windows.close(id) },
        ],
      };
    });
  },
});
