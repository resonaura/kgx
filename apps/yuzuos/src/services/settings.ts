/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, readSettings, SETTINGS, type SettingsPort } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import { text } from './bus.js';

const NAME = 'com.kazumigx.YuzuOS';
const PATH = '/com/kazumigx/YuzuOS';
const FACE = 'com.kazumigx.YuzuOS.Settings';

function parse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    // What is no text of settings changes none.
    return undefined;
  }
}
const isChange = (value: unknown): value is Parameters<SettingsPort['change']>[0] =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The settings of this shell on the bus of the session, for programs in other processes. */
export async function shareSettings(bus: DBusConnection, port: SettingsPort): Promise<() => void> {
  const unexport = bus.export(PATH, {
    name: FACE,
    methods: {
      Get: { in: '', out: 's', call: () => [JSON.stringify(port.state())] },
      Change: {
        in: 's',
        out: '',
        call: ([change]) => {
          const wanted = parse(text(change));
          // The port itself checks every field.
          if (isChange(wanted)) port.change(wanted);
          return [];
        },
      },
    },
    signals: { Changed: 's' },
  });
  if (!(await bus.requestName(NAME))) {
    unexport();
    throw new Error('Another shell runs in this session.');
  }
  let last = port.state();
  const leave = port.subscribe(() => {
    if (port.state() === last) return;
    last = port.state();
    const body = [JSON.stringify(last)];
    bus.emit({ path: PATH, interface: FACE, member: 'Changed', signature: 's', body });
  });
  return () => {
    leave();
    unexport();
  };
}

/** The settings of the shell, seen from a program. Without a shell they are those it begins with. */
export async function openSettings(
  bus: DBusConnection | null,
  report: (message: string) => void,
): Promise<{ readonly port: SettingsPort; readonly stop: () => void }> {
  const state = createValue(SETTINGS);
  const take = (value: unknown): void =>
    state.set((before) => readSettings(parse(text(value)), before));
  const call = (member: string, signature: string, body: readonly unknown[]) =>
    bus?.call({ destination: NAME, path: PATH, interface: FACE, member, signature, body });
  let leave: (() => Promise<void>) | undefined;
  try {
    leave = await bus?.subscribe({ interface: FACE, member: 'Changed' }, ([value]) => take(value));
    const [now] = (await call('Get', '', [])) ?? [];
    take(now);
  } catch (error) {
    report(`The shell does not tell its settings: ${String(error)}`);
  }
  return {
    port: {
      state: state.state,
      subscribe: state.subscribe,
      change: (change) => {
        call('Change', 's', [JSON.stringify(change)])?.catch((error: unknown) =>
          report(`The shell does not take the setting: ${String(error)}`),
        );
      },
    },
    stop: () => void leave?.().catch((error: unknown) => report(String(error))),
  };
}
