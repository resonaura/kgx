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

/** Power operations through logind. Only a ready session-lock client may advertise Lock. */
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
const LEDS = '/sys/class/leds';

/** The backlight of a built-in screen and keyboard LEDs. The kernel tells them, logind changes them. */
export async function openDisplay(
  service: Service | undefined,
  report: (message: string) => void,
  folder = LIGHTS,
  ledsFolder = LEDS,
): Promise<DisplayPort> {
  const state = createValue<DisplayState>({});
  const [name] = (await orNothing(readdir(folder))) ?? [];
  const read = async (base: string, dev: string, file: string): Promise<number> =>
    Number(await readFile(join(base, dev, file), 'utf8'));
  const most = name === undefined ? 0 : await read(folder, name, 'max_brightness');
  const leds = (await orNothing(readdir(ledsFolder))) ?? [];
  const kbdName = leds.find((entry) => /kbd_backlight/i.test(entry));
  const kbdMost = kbdName === undefined ? 0 : await read(ledsFolder, kbdName, 'max_brightness');
  const initial: { brightness?: number; keyboardBrightness?: number } = {};
  if (most > 0 && name !== undefined) {
    const now = await read(folder, name, 'brightness');
    initial.brightness = Math.round((now / most) * 100);
  }
  if (kbdMost > 0 && kbdName !== undefined) {
    const now = await read(ledsFolder, kbdName, 'brightness');
    initial.keyboardBrightness = Math.round((now / kbdMost) * 100);
  }
  if (initial.brightness !== undefined || initial.keyboardBrightness !== undefined) {
    state.set(() => initial);
  }
  return {
    state: state.state,
    subscribe: state.subscribe,
    setBrightness: (brightness) => {
      if (!service || name === undefined || most <= 0) return;
      // Never quite dark: the person has to see the way back.
      const part = Math.max(1, Math.min(100, brightness));
      state.set((prev) => ({ ...prev, brightness: part }));
      service
        .call(`${PATH}/session/auto`, 'org.freedesktop.login1.Session.SetBrightness', 'ssu', [
          'backlight',
          name,
          Math.max(1, Math.round((part / 100) * most)),
        ])
        .catch((error: unknown) => report(`Brightness: ${String(error)}`));
    },
    ...(kbdName !== undefined && kbdMost > 0
      ? {
          setKeyboardBrightness: (brightness: number) => {
            if (!service) return;
            const part = Math.max(0, Math.min(100, Math.round(brightness)));
            state.set((prev) => ({ ...prev, keyboardBrightness: part }));
            service
              .call(`${PATH}/session/auto`, 'org.freedesktop.login1.Session.SetBrightness', 'ssu', [
                'leds',
                kbdName,
                Math.round((part / 100) * kbdMost),
              ])
              .catch((error: unknown) => report(`Keyboard backlight: ${String(error)}`));
          },
        }
      : {}),
  };
}
