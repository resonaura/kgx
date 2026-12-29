/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '../../../core/shell.js';
import type { DesktopPorts } from '../../../core/ports.js';
import type { ShortcutsPort } from '../../../core/shortcuts.js';
import { say } from '../../../locale/messages.js';
import { wallDate } from '../../../locale/zones.js';
import { DAYS, type Automation, type Day } from '../library/types.js';
import { shortcutOfApp } from './apps.js';

/** What of the system automations look at. */
export interface Seen {
  /** `2026-12-29 08:30`, by the clock on the wall of the person. */
  readonly minute: string;
  readonly day: Day;
  readonly apps: ReadonlySet<string>;
  readonly quiet: boolean;
  readonly network: string | null;
  readonly battery: number | null;
  readonly plugged: boolean;
  readonly devices: ReadonlySet<string>;
}

const crossed = <Item>(
  before: ReadonlySet<Item>,
  now: ReadonlySet<Item>,
  wanted: Item | '',
): boolean =>
  wanted === '' ? [...now].some((one) => !before.has(one)) : now.has(wanted) && !before.has(wanted);

/** Whether what has changed is what the automation waits for. */
export function fires({ on, trigger }: Automation, before: Seen, now: Seen): boolean {
  if (!on) return false;
  switch (trigger.kind) {
    case 'time':
      return (
        before.minute !== now.minute &&
        now.minute.endsWith(` ${trigger.at}`) &&
        trigger.days.includes(now.day)
      );
    case 'app':
      return trigger.when === 'open'
        ? crossed(before.apps, now.apps, trigger.app)
        : crossed(now.apps, before.apps, trigger.app);
    case 'focus':
      return before.quiet !== now.quiet && now.quiet === (trigger.when === 'on');
    case 'wifi': {
      if (before.network === now.network) return false;
      const network = trigger.when === 'join' ? now.network : before.network;
      return network !== null && (trigger.network === '' || trigger.network === network);
    }
    case 'battery':
      if (trigger.when === 'charge') return !before.plugged && now.plugged;
      if (before.battery === null || now.battery === null) return false;
      return trigger.when === 'below'
        ? before.battery >= trigger.level && now.battery < trigger.level
        : before.battery <= trigger.level && now.battery > trigger.level;
    case 'device':
      return trigger.when === 'join'
        ? crossed(before.devices, now.devices, trigger.device)
        : crossed(now.devices, before.devices, trigger.device);
    default:
      return false;
  }
}

function look(shell: DesktopShell, now: number): Seen {
  const { ports } = shell;
  const { quiet, timeLocale } = shell.state().wishes;
  const wall = wallDate(new Date(now), timeLocale.timeZone);
  const two = (value: number): string => String(value).padStart(2, '0');
  const battery = ports.battery.state();
  const { enabled, networks } = ports.wifi.state();
  return {
    minute: `${wall.getUTCFullYear()}-${two(wall.getUTCMonth() + 1)}-${two(wall.getUTCDate())} ${two(wall.getUTCHours())}:${two(wall.getUTCMinutes())}`,
    day: DAYS[(wall.getUTCDay() + 6) % 7] ?? 'mon',
    apps: new Set(ports.apps.state().running),
    quiet,
    network: (enabled ? networks.find(({ connected }) => connected)?.name : undefined) ?? null,
    battery: battery.available ? battery.level : null,
    plugged: battery.plugged || battery.charging,
    devices: new Set(
      ports.bluetooth.state().devices.flatMap((one) => (one.connected ? [one.name] : [])),
    ),
  };
}

/** So long the icon of a shortcut in the dock may hop. */
const HOP = 700;
const LOOK_AGAIN = 5000;

/** The keys of the shortcuts, and what makes them run by themselves, for as long as the shell is. */
export function serveShortcuts(shell: DesktopShell, port: ShortcutsPort): () => void {
  const { ports } = shell;
  let before = look(shell, Date.now());
  const asked = new Set<string>();

  const run = async (automation: Automation): Promise<void> => {
    const shortcut = port.state().library.shortcuts.find(({ id }) => id === automation.shortcut);
    if (!shortcut || asked.has(automation.id)) return;
    if (automation.ask && ports.systemDialogs) {
      asked.add(automation.id);
      const t = (text: Parameters<typeof say>[1], values?: Parameters<typeof say>[2]): string =>
        say(shell.state().wishes.timeLocale.preferredLanguages, text, values);
      const { action } = await ports.systemDialogs
        .present({
          appId: port.app,
          title: t('Run “{name}”?', { name: shortcut.name }),
          description: t('An automation wants to run this shortcut.'),
          actions: [
            { id: 'no', label: t('Cancel'), variant: 'secondary' },
            { id: 'run', label: t('Run'), variant: 'primary' },
          ],
        })
        .finally(() => asked.delete(automation.id));
      if (action !== 'run') return;
    }
    port.run(shortcut.id, { by: 'automation' });
  };
  const check = (): void => {
    const now = look(shell, Date.now());
    const was = before;
    before = now;
    for (const automation of port.state().library.automations)
      if (fires(automation, was, now)) void run(automation);
  };

  let bound: readonly (() => void)[] = [];
  let keys = '';
  const bind = (): void => {
    const all = port
      .state()
      .library.shortcuts.flatMap(({ id, name, keys: own }) =>
        own === undefined ? [] : [{ id, name, own }],
      );
    const next = JSON.stringify(all);
    if (next === keys) return;
    keys = next;
    for (const free of bound) free();
    bound = all.map(({ id, name, own }) =>
      shell.shortcuts.registerAppShortcut(port.app, id, own, () => port.run(id), {
        label: name,
      }),
    );
  };
  bind();

  const hops = new Map<string, ReturnType<typeof setTimeout>>();
  const settle = (): void => {
    for (const app of shell.state().starting) {
      if (shortcutOfApp(app) === null || hops.has(app)) continue;
      hops.set(
        app,
        setTimeout(() => {
          hops.delete(app);
          shell.set({ starting: shell.state().starting.filter((one) => one !== app) });
        }, HOP),
      );
    }
  };

  const watched: readonly (keyof DesktopPorts & ('apps' | 'wifi' | 'battery' | 'bluetooth'))[] = [
    'apps',
    'wifi',
    'battery',
    'bluetooth',
  ];
  const stops = [
    ...watched.map((name) => ports[name].subscribe(check)),
    shell.subscribe(check),
    shell.subscribe(settle),
    port.subscribe(bind),
  ];
  const timer = setInterval(check, LOOK_AGAIN);
  return () => {
    clearInterval(timer);
    for (const hop of hops.values()) clearTimeout(hop);
    for (const stop of [...stops, ...bound]) stop();
  };
}
