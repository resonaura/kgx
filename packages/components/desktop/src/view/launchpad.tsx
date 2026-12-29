/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Launchpad } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { folderName } from '../core/categories.js';
import { useApps, useShell, useShellSelector } from './context.js';
import { useTranslation } from '../locale/i18n.js';

/** All programs of the computer, in the order that the person gave them. */
export const ScreenLaunchpad = React.memo(function ScreenLaunchpad(size: {
  readonly open: boolean;
  readonly controlled: boolean;
  readonly width: number;
  readonly height: number;
  readonly bottom: number;
}): React.ReactElement {
  const t = useTranslation();
  const shell = useShell();
  const { apps: port } = shell.ports;
  const dock = useShellSelector((state) => state.wishes.dock);
  const pages = useShellSelector((state) => state.wishes.launchpad);
  const apps = useApps();

  const menuOf = (id: string): readonly MenuEntry[] => {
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
  return (
    <Launchpad
      {...size}
      apps={apps.all}
      pages={pages}
      folderName={(ids) => t(folderName(ids.map((id) => apps.of(id).categories ?? [])))}
      menuOf={menuOf}
      {...(port.remove ? { onRemove: port.remove } : {})}
      onPagesChange={(launchpad) => shell.wish({ launchpad })}
      onLaunch={(id) => shell.open(id)}
      onClose={() => shell.set({ view: 'desk' })}
    />
  );
});
