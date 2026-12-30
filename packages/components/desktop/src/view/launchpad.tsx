/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Launchpad } from '@kgx/shell';
import { folderName } from '../core/categories.js';
import { travelOf } from '../gestures/travel.js';
import { useAppMenu } from './apps/menu.js';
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
  const travel = travelOf(shell);
  const { apps: port } = shell.ports;
  const pages = useShellSelector((state) => state.wishes.launchpad);
  const apps = useApps();
  const onZoom = React.useCallback((deltaY: number) => travel.zoom(deltaY), [travel]);

  const menuOf = useAppMenu();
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
      onZoom={onZoom}
      bindSwipe={travel.bindLaunchpad}
    />
  );
});
