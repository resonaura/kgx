/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createValue, type DisplayPort, type SessionEnd, type SessionPort } from '@kgx/desktop';
import type { DisplayState } from '@kgx/shell';
import { orNothing } from '@kgx/yuzu-registry/node';
import type { Service } from './bus.js';

const PATH = '/org/freedesktop/login1';
const MANAGER = 'org.freedesktop.login1.Manager';
const METHODS = { sleep: 'Suspend', restart: 'Reboot', 'shut-down': 'PowerOff' } as const;

/**
 * The end of a session by logind. There is no lock screen yet, so nothing here offers to lock
 * (K10.8 of `PLAN.md`): a screen that only looks locked would be worse than none.
 */
export async function openSession(
  service: Service,
  leave: () => void,
  report: (message: string) => void,
): Promise<SessionPort> {
  const can: SessionEnd[] = ['log-out'];
  for (const [how, member] of Object.entries(METHODS)) {
    const [answer] = await service.call(PATH, `${MANAGER}.Can${member}`);
    if (answer === 'yes' || answer === 'challenge') can.push(how as keyof typeof METHODS);
  }
  return {
    can,
    end: (how) => {
      if (how === 'log-out') leave();
      if (!can.includes(how) || how === 'log-out' || how === 'lock' || how === 'restart-shell')
        return;
      service
        // `true`: logind may ask the person for a password.
        .call(PATH, `${MANAGER}.${METHODS[how]}`, 'b', [true])
        .catch((error: unknown) => report(`${how}: ${String(error)}`));
    },
  };
}

/** The same session, whose shell can also begin anew where something starts it again. */
export const withRestart = (
  { can, end }: SessionPort,
  restart: (() => void) | undefined,
): SessionPort =>
  restart
    ? {
        can: [...can, 'restart-shell'],
        end: (how) => (how === 'restart-shell' ? restart() : end(how)),
      }
    : { can, end };

const LIGHTS = '/sys/class/backlight';

/** The backlight of a built-in screen. The kernel tells it, logind may change it. */
export async function openDisplay(
  service: Service | undefined,
  report: (message: string) => void,
  folder = LIGHTS,
): Promise<DisplayPort> {
  const state = createValue<DisplayState>({});
  const [name] = (await orNothing(readdir(folder))) ?? [];
  const read = async (file: string): Promise<number> =>
    Number(await readFile(join(folder, name ?? '', file), 'utf8'));
  const most = name === undefined ? 0 : await read('max_brightness');
  if (most > 0) {
    const now = await read('brightness');
    state.set(() => ({ brightness: Math.round((now / most) * 100) }));
  }
  return {
    state: state.state,
    subscribe: state.subscribe,
    setBrightness: (brightness) => {
      if (!service || name === undefined || most <= 0) return;
      // Never quite dark: the person has to see the way back.
      const part = Math.max(1, Math.min(100, brightness));
      state.set(() => ({ brightness: part }));
      service
        .call(`${PATH}/session/auto`, 'org.freedesktop.login1.Session.SetBrightness', 'ssu', [
          'backlight',
          name,
          Math.max(1, Math.round((part / 100) * most)),
        ])
        .catch((error: unknown) => report(`Brightness: ${String(error)}`));
    },
  };
}
