/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { access, open, constants } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import {
  WISHES,
  type SessionPort,
  type SettingsPort,
  type BatteryPort,
  type LockPreferences,
  type Account,
} from '@kgx/desktop';
import { number, text, texts, type Service } from '../services/bus.js';

const location = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
async function image(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 2_000_000) return undefined;
    const bytes = await file.readFile();
    const mime =
      bytes.readUInt16BE(0) === 0xffd8
        ? 'jpeg'
        : bytes.readUInt32BE(0) === 0x89504e47
          ? 'png'
          : bytes.toString('ascii', 8, 12) === 'WEBP'
            ? 'webp'
            : undefined;
    return mime ? 'data:image/' + mime + ';base64,' + bytes.toString('base64') : undefined;
  } finally {
    await file.close();
  }
}

export async function accounts(service: Service): Promise<Account[]> {
  const [paths] = await service.call(
    '/org/freedesktop/Accounts',
    'org.freedesktop.Accounts.ListCachedUsers',
  );
  const rows = await Promise.all(
    texts(paths).map(async (path) => {
      const user = await service.properties(path, 'org.freedesktop.Accounts.User');
      const id = text(user.UserName);
      const shell = text(user.Shell);
      if (
        user.SystemAccount ||
        user.Locked ||
        !user.LocalAccount ||
        !id ||
        /\/(false|nologin)$/.test(shell)
      )
        return [];
      const profile: Account = { id, name: text(user.RealName) || id, shell };
      if (number(user.Uid) === process.getuid?.() && id === userInfo().username) {
        const icon = join('/var/lib/AccountsService/icons', id);
        profile.avatar =
          (await image(icon).catch(() => undefined)) ??
          (await image(join(userInfo().homedir, '.face')).catch(() => undefined));
      }
      return [profile];
    }),
  );
  return rows.flat();
}

export function deadline(p: LockPreferences, plugged: boolean) {
  if (p.grace < 0) return 0;
  const deadlines = [p.saver, plugged ? p.mains : p.battery].filter((t) => t >= 0);
  return deadlines.length ? Math.min(...deadlines) + p.grace : 0;
}

export async function openLocker(
  session: SessionPort,
  service: Service | undefined,
  report: (message: string) => void,
  waylandDisplay?: string,
) {
  const folder = location('../../dist/lock/');
  const guard = join(folder, 'guard');
  await access(guard, constants.X_OK);
  const username = userInfo().username;
  const users = service
    ? await accounts(service).catch(() => {
        report('AccountsService unavailable');
        return [];
      })
    : [];
  const account = users.find((person) => person.id === username) ?? {
    id: username,
    name: username,
  };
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
        JSON.stringify({ account, preferences: WISHES.lock, wallpaper: WISHES.wallpaper }),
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
      const { wallpaper, dark, timeLocale, lock: preferences } = settings.state().wishes;
      const delay = deadline(preferences, battery.state().plugged);
      if (delay !== seconds) {
        seconds = delay;
        send('idle ' + delay);
      }
      const next = JSON.stringify({ preferences, wallpaper, dark, timeLocale });
      if (next === last) return;
      last = next;
      const id = ++generation;
      const apply = (image?: string) => {
        if (generation === id)
          send(
            'config ' +
              Buffer.from(
                JSON.stringify({ account, preferences, wallpaper, dark, timeLocale, image }),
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
      unplug = battery.subscribe(sync);
    sync();
    return () => {
      generation++;
      stop();
      unplug();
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
