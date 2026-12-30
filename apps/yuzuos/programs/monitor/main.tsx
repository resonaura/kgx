/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import * as React from 'react';
import { createValue, iconLook } from '@kgx/desktop';
import {
  linkTo,
  MonitorApp,
  monitorMenus,
  MonitorPartWindow,
  openMonitor,
  partSize,
  samePart,
  type MonitorPart,
} from '@kgx/desktop/programs';
import { createAppIcons } from '@kgx/icons/node';
import { defineProgram, type ShownWindow, type Space } from '@kgx/yuzu-host/program';
import { linuxMonitor } from '@kgx/yuzu-monitor/client';
import { cacheFolder, stateFile } from '../../src/apps/folders.js';
import { readOwners, withOwners, type Owners } from '../../src/apps/owners.js';
import { Pictures } from '../../src/apps/pictures.js';
import { IconThemes } from '../../src/apps/theme.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { FILES } from '../../src/programs/names.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Activity Monitor: ${String(error)}`);

export default defineProgram({
  start: ({ host, desktop, windows }) => {
    const { env } = process;
    const parts = new Map<ShownWindow, MonitorPart>();
    let main: ShownWindow | undefined;
    const settings = settingsFrom(desktop, report);
    const drawn = createValue(0);
    const pictures = new Pictures({
      icons: createAppIcons({ cacheRoot: `${cacheFolder(env)}/icons` }),
      themes: new IconThemes(env),
      onChange: () => drawn.set((count) => count + 1),
      report,
    });

    let owners: Owners | undefined;
    const learn = (): void =>
      void readOwners(env)
        .then((read) => {
          owners = read;
          drawn.set((count) => count + 1);
        })
        .catch(report);
    learn();
    // A program may be installed while the monitor runs.
    const unlearn = host.registry.onChange(learn);

    const show = (part: MonitorPart): void => {
      const known = [...parts].find(([, one]) => samePart(one, part))?.[0];
      if (known && part.kind !== 'report') {
        known.focus();
        return;
      }
      // A newer sample of the same process takes the place of the older one.
      known?.close();
      const { width, height, title } = partSize(part);
      const window = windows.open({
        title: 'title' in part ? part.title : (title ?? 'Activity Monitor'),
        width,
        height,
        render: (space) => <MonitorPartWindow window={space} session={session} part={part} />,
      });
      parts.set(window, part);
      window.onClose(() => parts.delete(window));
    };
    const session = openMonitor(
      {
        backend: withOwners(linuxMonitor({ report }), () => owners),
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        reveal: (path) => void host.registry.open(FILES, [linkTo('reveal', path)]).catch(report),
        show,
      },
      openStore(join(dirname(stateFile(env)), 'monitor.json'), report),
    );

    function Main({ space }: { readonly space: Space }) {
      const count = React.useSyncExternalStore(drawn.subscribe, drawn.state, drawn.state);
      const { wishes } = React.useSyncExternalStore(
        settings.subscribe,
        settings.state,
        settings.state,
      );
      // Another function makes the table ask for the pictures again, once one of them is drawn.
      const iconOf = React.useMemo(() => {
        const look = iconLook(wishes);
        return (app: string) =>
          count < 0 ? undefined : pictures.get(app, owners?.byName(app)?.icon, look);
      }, [count, wishes]);
      return <MonitorApp window={space} session={session} iconOf={iconOf} />;
    }

    const stop = shareMenus(
      host.applicationMenu,
      () => monitorMenus(session),
      [session.kept.subscribe, session.view.subscribe],
      report,
    );
    session.runs.set(() => true);
    return {
      open: (given) => {
        session.follow(given);
        if (main) {
          main.focus();
          return;
        }
        main = windows.open({ render: (space) => <Main space={space} /> });
        main.onClose(() => (main = undefined));
      },
      end: async () => {
        unlearn();
        stop();
      },
    };
  },
});
