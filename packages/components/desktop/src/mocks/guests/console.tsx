/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { osLog } from '../../core/log/bus.js';
import type { LogEntry, LogPort } from '../../core/log/types.js';
import type { ShortcutsPort } from '../../core/shortcuts.js';
import {
  ConsoleApp,
  consoleMenus,
  ConsoleSession,
  PageLog,
  pageLogPort,
} from '../../programs/console/index.js';
import { isOver } from '../../programs/print/index.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import type { MockSystem } from '../system.js';
import { useProgramWindow, type Props } from '../window.js';

const Console = React.memo(function Console({
  session,
  ...props
}: Props & { readonly session: ConsoleSession }) {
  React.useEffect(() => session.start(), [session]);
  return <ConsoleApp window={useProgramWindow(props)} session={session} />;
});

/** Says what becomes other in a state, whenever it does. */
function tell<State>(
  port: { readonly state: () => State; readonly subscribe: (listener: () => void) => () => void },
  parts: (state: State) => Readonly<Record<string, string>>,
  say: (name: string, now: string | undefined, before: string | undefined) => void,
): () => void {
  let known = parts(port.state());
  return port.subscribe(() => {
    const now = parts(port.state());
    const before = known;
    known = now;
    for (const name of new Set([...Object.keys(now), ...Object.keys(before)]))
      if (now[name] !== before[name]) say(name, now[name], before[name]);
  });
}

const says =
  (process: string, category: string) =>
  (message: string, more: Partial<LogEntry> = {}): void =>
    osLog.write({
      level: 'default',
      process,
      subsystem: 'com.kazumigx.yuzuos',
      category,
      message,
      ...more,
    });

/** What the desktop does, for those who look at its messages. */
function follow({ ports, compositor }: MockSystem, { printing }: GuestHome): () => void {
  const apps = says('Desktop', 'apps');
  const wifi = says('Network', 'wifi');
  const sound = says('Sound', 'output');
  const battery = says('Power', 'battery');
  const jobs = says('Print Center', 'jobs');
  const printers = says('Print Center', 'printers');
  const notes = says('Desktop', 'notifications');
  const windows = says('Compositor', 'windows');
  return all([
    tell(
      compositor,
      (state) =>
        Object.fromEntries(
          state.windows.map(({ id, appId }) => [String(id), appId ?? 'a program']),
        ),
      (id, now, before) =>
        windows(
          now === undefined ? `Window ${id} of ${before} closed` : `Window ${id} of ${now} opened`,
          {
            activity: `window ${id}`,
          },
        ),
    ),
    tell(
      ports.apps,
      ({ running }) => Object.fromEntries(running.map((id) => [id, 'on'])),
      (id, now) => apps(now ? `${id} started` : `${id} ended`),
    ),
    tell(
      ports.wifi,
      ({ enabled, networks }) => ({
        power: enabled ? 'on' : 'off',
        network: networks.find(({ connected }) => connected)?.name ?? 'none',
      }),
      (name, now) => wifi(`${name}: ${now}`),
    ),
    tell(
      ports.sound,
      ({ volume, muted }) => ({ volume: `${Math.round(volume)} %`, muted: String(muted) }),
      (name, now) => sound(`${name}: ${now}`, { level: 'info' }),
    ),
    tell(
      ports.battery,
      ({ level, charging }) => ({
        level: `${Math.round(level)} %`,
        charging: String(charging),
      }),
      (name, now) => battery(`${name}: ${now}`, { level: 'info' }),
    ),
    tell(
      ports.notifications,
      (list) => Object.fromEntries(list.map(({ id, appName }) => [id, appName])),
      (id, now) => {
        // Only from whom: what is in it is nobody else's business.
        if (now) notes(`${now} shows a notification`, { activity: id });
      },
    ),
    tell(
      printing.port,
      ({ jobs: list }) => Object.fromEntries(list.map(({ id, state }) => [id, state])),
      (id, now) => {
        const job = printing.port.state().jobs.find((one) => one.id === id);
        if (!job || now === undefined) return;
        jobs(`${id} on ${job.printer}: ${now}`, {
          activity: id,
          level: now === 'failed' ? 'error' : 'default',
          more: { pages: String(job.pages ?? 0), over: String(isOver(job)) },
        });
      },
    ),
    tell(
      printing.port,
      ({ printers: list }) => Object.fromEntries(list.map(({ id, state }) => [id, state])),
      (id, now) => printers(`${id}: ${now ?? 'removed'}`, { level: 'info' }),
    ),
  ]);
}
const all = (stops: readonly (() => void)[]) => (): void => {
  for (const stop of stops) stop();
};

/** How runs of shortcuts end; what they work with stays between the person and them. */
function followShortcuts(port: ShortcutsPort): () => void {
  const runs = says('Shortcuts', 'run');
  let known = port.state();
  return port.subscribe(() => {
    const before = known;
    known = port.state();
    const nameOf = (id: string): string =>
      known.library.shortcuts.find((one) => one.id === id)?.name ?? id;
    for (const id of known.running.keys())
      if (!before.running.has(id)) runs(`${nameOf(id)} runs`, { activity: id });
    if (known.library.runs === before.library.runs) return;
    const old = new Set(before.library.runs);
    for (const run of known.library.runs) {
      if (old.has(run)) continue;
      const { shortcut, status, ms, by, problem } = run;
      runs(`${nameOf(shortcut)}: ${status} after ${Math.round(ms)} ms`, {
        activity: shortcut,
        level: status === 'failed' ? 'error' : 'default',
        more: { by, ...(problem ? { problem } : {}) },
      });
    }
  });
}

export function consoleGuest(home: GuestHome): Guest & { readonly logs: LogPort } {
  const { keep, dialogs, io } = home;
  const eventTarget =
    typeof window !== 'undefined'
      ? window
      : { addEventListener: () => undefined, removeEventListener: () => undefined };
  const page = new PageLog({
    target: eventTarget,
    console,
    store: keep('reports'),
    about: () => [
      [
        'Runtime',
        typeof navigator !== 'undefined'
          ? navigator.userAgent
          : `Native (${(globalThis as { process?: { platform?: string } }).process?.platform ?? 'unknown'})`,
      ],
      ['Location', typeof location !== 'undefined' ? location.pathname : 'native://desktop'],
    ],
  });
  const logs = pageLogPort(page, 'YuzuOS');
  const session = new ConsoleSession(logs, {
    copy: createPageHost().copy,
    save: async (name, text) => {
      const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
      if (path) await io.write(path, new TextEncoder().encode(text));
    },
  });
  return {
    id: 'console',
    logs,
    draw: (props) => <Console {...props} session={session} />,
    menus: () => consoleMenus(session),
    start: (system) => {
      const stops = [page.start(), follow(system, home)];
      const { shortcuts } = system.ports;
      if (shortcuts) stops.push(followShortcuts(shortcuts));
      return all(stops);
    },
    end: () => session.stop(),
  };
}
