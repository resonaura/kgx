/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import type { DBusConnection } from '@kgx/platform-desktop';
import { programEnv, withOurDialogs } from '../../src/apps/port.js';
import { tellEnvironment } from '../../src/services/environment.js';

type Asked = Parameters<DBusConnection['call']>[0];

const busWith = (systemd: boolean): { readonly bus: DBusConnection; readonly asked: Asked[] } => {
  const asked: Asked[] = [];
  const bus: Pick<DBusConnection, 'call' | 'hasOwner'> = {
    call: (one: Asked) => {
      asked.push(one);
      return Promise.resolve([]);
    },
    hasOwner: () => Promise.resolve(systemd),
  };
  return { bus: bus as DBusConnection, asked };
};

it('has the portals look at the desktop again once they are told of it', async () => {
  const { bus, asked } = busWith(true);
  await tellEnvironment(bus, programEnv({ SECRET: 'x' }, 'wayland-1', 3));
  expect(asked.map(({ member }) => member)).toEqual([
    'UpdateActivationEnvironment',
    'SetEnvironment',
    'TryRestartUnit',
  ]);
  expect(asked[1]?.body).toEqual([
    expect.arrayContaining([
      'WAYLAND_DISPLAY=wayland-1',
      'DISPLAY=:3',
      'XDG_CURRENT_DESKTOP=YuzuOS',
    ]),
  ]);
  expect(JSON.stringify(asked[1]?.body)).not.toContain('SECRET');
  expect(asked[2]?.body).toEqual(['xdg-desktop-portal.service', 'replace']);
});

it('leaves a system without systemd alone', async () => {
  const { bus, asked } = busWith(false);
  await tellEnvironment(bus, programEnv({}, 'wayland-1'));
  expect(asked).toHaveLength(1);
});

it('sends programs from elsewhere to the desktop for their files', () => {
  expect(programEnv({ GTK_USE_PORTAL: '0' }, 'wayland-1')).toMatchObject({
    GTK_USE_PORTAL: '1',
    QT_QPA_PLATFORMTHEME: 'xdgdesktopportal',
  });
});

it('does not let a launcher bring the dialogs of another desktop', () => {
  const launcher = [
    'env',
    'QT_QPA_PLATFORM=wayland',
    'QT_QPA_PLATFORMTHEME=gtk3',
    'Telegram',
    '--',
  ];
  expect(withOurDialogs(launcher)).toEqual(['env', 'QT_QPA_PLATFORM=wayland', 'Telegram', '--']);
  const other = ['tool', 'QT_QPA_PLATFORMTHEME=gtk3'];
  expect(withOurDialogs(other)).toEqual(other);
  expect(withOurDialogs(['env', 'tool', ...other])).toEqual(['env', 'tool', ...other]);
});
