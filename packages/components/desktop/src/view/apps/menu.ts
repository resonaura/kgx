/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MenuEntry } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useApps, useShell, useShellSelector } from '../context.js';

/** What a second button on a program shows, wherever all of them are. */
export function useAppMenu(): (id: string) => readonly MenuEntry[] {
  const t = useTranslation();
  const shell = useShell();
  const { apps: port } = shell.ports;
  const dock = useShellSelector((state) => state.wishes.dock);
  const apps = useApps();
  return (id) => {
    const app = apps.of(id);
    const kept = id === port.desktopApp || dock.apps.includes(id);
    const list = kept ? dock.apps.filter((other) => other !== id) : [...dock.apps, id];
    return [
      { label: t('Open'), onSelect: () => shell.open(id) },
      {
        label: t('Keep in Dock'),
        checked: kept,
        disabled: id === port.desktopApp,
        onSelect: () => shell.wish({ dock: { ...dock, apps: list } }),
      },
      ...(port.remove && app.removable
        ? [
            'separator' as const,
            { label: t('Remove…'), destructive: true, onSelect: () => port.remove?.(id) },
          ]
        : []),
    ];
  };
}
