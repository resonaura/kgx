/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import {
  WISHES,
  type SessionPort,
  type SettingsPort,
  type BatteryPort,
  type LockPreferences,
} from '@kgx/desktop';
import type { PeoplePort } from '@kgx/desktop/programs';
import { image } from './people.js';

const location = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
export function deadline(p: LockPreferences, plugged: boolean) {
  if (p.grace < 0) return 0;
  const deadlines = [p.saver, plugged ? p.mains : p.battery].filter((t) => t >= 0);
  return deadlines.length ? Math.min(...deadlines) + p.grace : 0;
}

export async function openLocker(
  session: SessionPort,
  people: PeoplePort,
  report: (message: string) => void,
  waylandDisplay?: string,
) {
  const folder = location('../../dist/lock/');
  const guard = join(folder, 'guard');
  await access(guard, constants.X_OK);
  const child = spawn(guard, [join(folder, 'pam'), join(folder, 'screen.js')], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: waylandDisplay ? { ...process.env, WAYLAND_DISPLAY: waylandDisplay } : process.env,
  });
  const lines = createInterface({ input: child.stdout });
  let running = true;
  const send = (command: string) => {
    if (running && child.stdin.writable) child.stdin.write(command + '\n');
    else report('The Wayland lock service is unavailable.');
  };
  child.stdin.on('error', () => {
    running = false;
    report('Lock service connection closed.');
  });
  child.on('exit', () => {
    if (running) report('Lock service stopped.');
    running = false;
  });
  send(
    'config ' +
      Buffer.from(
        JSON.stringify({
          account: people.state().me,
          preferences: WISHES.lock,
          wallpaper: WISHES.wallpaper,
          fonts: WISHES.fonts,
        }),
      ).toString('base64'),
  );
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Session lock startup timed out'));
      }, 5000);
      lines.once('line', (value) => {
        clearTimeout(timer);
        if (value === 'ready') resolve();
        else reject(new Error('Invalid session lock response'));
      });
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once('exit', () => {
        clearTimeout(timer);
        reject(new Error('No Wayland session lock support or missing PAM policy'));
      });
    });
  } catch (error) {
    child.stdin.end();
    throw error;
  }
  const port: SessionPort = {
    get can(): SessionPort['can'] {
      return running ? [...session.can, 'lock'] : session.can;
    },
    end: (how) => (how === 'lock' ? send('lock') : session.end(how)),
  };
  const follow = (settings: SettingsPort, battery: BatteryPort) => {
    let last = '',
      seconds = -1,
      generation = 0;
    const sync = () => {
      const { wallpaper, dark, timeLocale, fonts, lock: preferences } = settings.state().wishes;
      const delay = deadline(preferences, battery.state().plugged);
      if (delay !== seconds) {
        seconds = delay;
        send('idle ' + delay);
      }
      const account = people.state().me;
      const next = JSON.stringify({ account, preferences, wallpaper, dark, timeLocale, fonts });
      if (next === last) return;
      last = next;
      const id = ++generation;
      const apply = (image?: string) => {
        if (generation === id)
          send(
            'config ' +
              Buffer.from(
                JSON.stringify({ account, preferences, wallpaper, dark, timeLocale, fonts, image }),
              ).toString('base64'),
          );
      };
      if (/^glide-[a-z]+$/.test(wallpaper)) {
        const file = wallpaper.slice(6) + (dark ? '-dark' : '-light') + '.png';
        void image(location('../../share/yuzuos/wallpapers/glide/thumbs/' + file)).then(apply, () =>
          apply(),
        );
      } else apply();
    };
    const stop = settings.subscribe(sync),
      unplug = battery.subscribe(sync),
      leave = people.subscribe(sync);
    sync();
    return () => {
      generation++;
      stop();
      unplug();
      leave();
    };
  };
  return {
    port,
    follow,
    stop: () => {
      running = false;
      child.stdin.end();
      lines.close();
    },
  };
}
