/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell, SearchIcon, SessionEnd } from '@kgx/desktop';
import { matchName } from '@kgx/shell';
import type { SearchHost } from '../host.js';
import type { Found, SearchProvider } from '../provider.js';

const ENDS: Readonly<
  Record<
    SessionEnd,
    readonly [
      title: string,
      icon: 'lock' | 'moon' | 'refresh' | 'stop' | 'user',
      ...words: string[],
    ]
  >
> = {
  lock: ['Lock Screen', 'lock', 'заблокировать', 'заблокувати'],
  sleep: ['Sleep', 'moon', 'сон', 'suspend'],
  restart: ['Restart', 'refresh', 'перезагрузить', 'перезавантажити', 'reboot'],
  'shut-down': ['Shut Down', 'stop', 'выключить', 'вимкнути', 'power off'],
  'log-out': ['Log Out', 'user', 'выйти', 'вийти'],
  'restart-shell': [
    'Restart Shell',
    'refresh',
    'reload shell',
    'перезапустить оболочку',
    'перезапустити оболонку',
  ],
};
const LEVEL =
  /^(volume|sound|громкость|гучність|brightness|яркость|яскравість)\s+(\d{1,3})\s*%?$/iu;

/** What the shell can do by its name. */
export const commands = (
  shell: DesktopShell,
  { emptyTrash, screenshot }: SearchHost,
): SearchProvider => ({
  id: 'command',
  group: 'Commands',
  priority: 50,
  search: (query) => {
    const { ports } = shell;
    const { wishes } = shell.state();
    const command = (
      key: string,
      title: string,
      icon: SearchIcon,
      run: () => void | Promise<void>,
      words: readonly string[] = [],
      score = matchName(query, title, words),
    ): Found => ({
      key,
      score: score * 0.96,
      title,
      detail: 'Command',
      icon,
      actions: [{ id: 'run', label: 'Run', run }],
    });
    const [, what = '', level = ''] = LEVEL.exec(query) ?? [];
    const percent = Math.min(100, Number(level));
    const bright = /^(b|я)/iu.test(what);
    const { installed, running } = ports.apps.state();
    const sound = ports.sound.state();
    return [
      ...(what !== '' && bright && ports.display.state().brightness !== undefined
        ? [
            command(
              'brightness',
              `Brightness ${percent}%`,
              { name: 'sun' },
              () => ports.display.setBrightness(percent),
              [],
              1,
            ),
          ]
        : []),
      ...(what !== '' && !bright && sound.available
        ? [
            command(
              'volume',
              `Volume ${percent}%`,
              { name: 'volume-2' },
              () => shell.setVolume(percent),
              [],
              1,
            ),
          ]
        : []),
      command(
        'dark',
        wishes.dark ? 'Turn Off Dark Mode' : 'Turn On Dark Mode',
        { name: wishes.dark ? 'sun' : 'moon' },
        () => shell.wish({ dark: !shell.state().wishes.dark }),
        ['toggle dark mode', 'dark mode', 'light mode', 'тёмная тема', 'темна тема'],
      ),
      command(
        'quiet',
        wishes.quiet ? 'Turn Off Focus' : 'Turn On Focus',
        { name: 'bell' },
        () => shell.wish({ quiet: !shell.state().wishes.quiet }),
        ['do not disturb', 'toggle focus', 'не беспокоить', 'не турбувати'],
      ),
      ...(sound.available
        ? [
            command(
              'mute',
              sound.muted ? 'Unmute' : 'Mute',
              { name: sound.muted ? 'volume-2' : 'volume-x' },
              () => shell.command('mute'),
              ['sound', 'звук', 'без звука'],
            ),
          ]
        : []),
      command('overview', 'Show All Windows', { name: 'layers' }, () => shell.command('overview'), [
        'overview',
      ]),
      command('launchpad', 'Show Launchpad', { name: 'layout-grid' }, () =>
        shell.command('launchpad'),
      ),
      command('desktop', 'Show Desktop', { name: 'monitor' }, () => shell.command('show-desktop')),
      ...(emptyTrash
        ? [
            command('trash', 'Empty Trash', { name: 'trash' }, emptyTrash, [
              'очистить корзину',
              'очистити кошик',
            ]),
          ]
        : []),
      ...(screenshot
        ? [
            command('screenshot', 'Take Screenshot', { name: 'image' }, screenshot, [
              'screenshot',
              'снимок экрана',
              'знімок екрана',
            ]),
          ]
        : []),
      ...ports.session.can.map((how) => {
        const [title, icon, ...words] = ENDS[how];
        return command(how, title, { name: icon }, () => shell.leaveSession(how), words);
      }),
      ...running.flatMap((id) => {
        const app = installed.find((one) => one.id === id);
        if (!app || id === ports.apps.desktopApp) return [];
        const quit = command(`quit:${id}`, `Quit ${app.name}`, { app: id }, () =>
          ports.apps.quit(id),
        );
        // The name of the program alone means the program.
        return /^(q|й|в|з)/iu.test(query) ? [quit] : [];
      }),
    ];
  },
});
