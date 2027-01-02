/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { BarMenu } from '@kgx/shell';
import { createValue } from '../core/value.js';
import type { StorePort } from '../core/ports.js';
import type { LockScreenController } from '../lock/controller.js';
import type { LivePart } from '../programs/live.js';
import {
  LiveIcon,
  MonitorApp,
  monitorMenus,
  MonitorPartWindow,
  openMonitor,
  partSize,
  samePart,
  BrowserMonitor,
  type MonitorPart,
  type MonitorSession,
  type SystemMonitorBackend,
} from '../programs/monitor/index.js';
import { HEADER } from '../programs/tools.js';
import { useApps } from '../view/context.js';
import { createPageClipboard } from './page.js';
import { useProgramWindow, type Props } from './window.js';
import { createMemoryStore, type MockSystem } from './system.js';

const ID = 'monitor';

export interface PageMonitor {
  readonly session: MonitorSession;
  readonly icons: Readonly<Record<string, LivePart>>;
  /** What is in a window beside the main one; undefined for the main one. */
  readonly partOf: (window: number) => MonitorPart | undefined;
  /** The system comes later: it needs the programs, and this one tells of the system. */
  readonly join: (system: MockSystem) => void;
}

/** The monitor of a page. What it shows is measured, and nothing is made up. */
export function createPageMonitor(
  store: StorePort = createMemoryStore(),
  lock?: LockScreenController,
  backendOverride?: SystemMonitorBackend,
): PageMonitor {
  const joined = createValue<MockSystem | null>(null);
  const parts = new Map<number, MonitorPart>();
  const windows = () => joined.state()?.compositor.state().windows ?? [];
  const show = (part: MonitorPart): void => {
    const system = joined.state();
    if (!system) return;
    const open = new Set(windows().map(({ id }) => id));
    for (const id of parts.keys()) if (!open.has(id)) parts.delete(id);
    const known = [...parts].find(([, one]) => samePart(one, part));
    if (known) {
      // A newer sample of the same process takes the place of the older one.
      parts.set(known[0], part);
      system.compositor.focus(known[0]);
      return;
    }
    const { width, height, title } = partSize(part);
    const id = system.compositor.open({
      appId: ID,
      title: 'title' in part ? part.title : (title ?? ID),
      width,
      height,
      minWidth: Math.min(width, 240),
      minHeight: HEADER + 100,
      wantsFrame: false,
    });
    parts.set(id, part);
  };
  const session = openMonitor(
    {
      backend:
        backendOverride ??
        new BrowserMonitor({
          apps: () => {
            const system = joined.state();
            if (!system) return [];
            const { installed, running } = system.ports.apps.state();
            return running.map((id) => ({
              id,
              name: installed.find((app) => app.id === id)?.name ?? id,
              windows: windows().filter(({ appId }) => appId === id).length,
            }));
          },
          quit: (id) => joined.state()?.ports.apps.quit(id),
          user: () => lock?.platform.profile.state().id ?? 'page',
        }),
      copy: (text) => createPageClipboard().copy(text),
      liveIcon: true,
      show,
    },
    store,
  );
  return {
    session,
    icons: { [ID]: () => (size) => <LiveIcon session={session} size={size} /> },
    partOf: (window) => parts.get(window),
    join: (system) => {
      joined.set(() => system);
      const { apps } = system.ports;
      const tell = (): void => session.runs.set(() => apps.state().running.includes(ID));
      tell();
      apps.subscribe(tell);
    },
  };
}

export const monitorIn = ({ session }: PageMonitor): readonly BarMenu[] => monitorMenus(session);

export const MonitorView = React.memo(function MonitorView({
  monitor: { session, partOf },
  ...props
}: Props & { readonly monitor: PageMonitor }) {
  const window = useProgramWindow(props);
  const { of } = useApps();
  const iconOf = React.useCallback((app: string) => of(app).icon, [of]);
  const part = partOf(props.id);
  return part ? (
    <MonitorPartWindow window={window} session={session} part={part} />
  ) : (
    <MonitorApp window={window} session={session} iconOf={iconOf} />
  );
});
