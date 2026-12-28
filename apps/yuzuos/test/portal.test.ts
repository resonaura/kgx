/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WISHES } from '@kgx/desktop';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fakeBus, type FakeBus } from '../../../packages/platform/desktop/test/dbus/daemon.js';
import { matcherOf, patternsOf } from '../src/apps/mime.js';
import { plain } from '../src/services/bus.js';
import { lookOf } from '../src/services/look.js';
import { openReveal } from '../src/services/reveal.js';
import {
  openChooserPortal,
  openLookPortal,
  type ChooserRequest,
  type ChosenPaths,
} from '../src/services/portal.js';

const PATH = '/org/freedesktop/portal/desktop';
const HANDLE = '/org/freedesktop/portal/desktop/request/1_5/t';
let bus: FakeBus;
let client: DBusConnection;
const report = vi.fn();

beforeEach(async () => {
  bus = await fakeBus();
  bus.daemon = ({ member }) =>
    member === 'RequestName' ? { signature: 'u', body: [1] } : { signature: '', body: [] };
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  client = await DBusConnection.connect(socket, 1000);
});
afterEach(async () => {
  client.close();
  await bus.close();
  vi.clearAllMocks();
});

const bytes = (text: string): readonly number[] => [...new TextEncoder().encode(text), 0];
const call = async (member: string, options: Readonly<Record<string, Variant>> = {}) => {
  const { body } = await bus.call({
    path: PATH,
    interface: 'org.freedesktop.impl.portal.FileChooser',
    member,
    signature: 'osssa{sv}',
    body: [HANDLE, 'org.example.Tea', '', 'Pick a tea', new Map(Object.entries(options))],
  });
  return (body ?? []).map(plain);
};

describe('the dialogs for files of other programs', () => {
  const ask =
    vi.fn<(request: ChooserRequest, signal: AbortSignal) => Promise<ChosenPaths | null>>();
  beforeEach(() => openChooserPortal({ bus: client, ask, report }));

  it('asks for what the program wants, and answers with links', async () => {
    ask.mockResolvedValue({ paths: ['/home/me/a b.png'], filter: 1 });
    const pictures = [
      'Pictures',
      [
        [1, 'image/*'],
        [0, '*.[jJ]pg'],
      ],
    ];
    const reply = await call('OpenFile', {
      multiple: new Variant('b', true),
      accept_label: new Variant('s', '_Pour'),
      current_folder: new Variant('ay', bytes('/home/me')),
      filters: new Variant('a(sa(us))', [['All', [[0, '*']]], pictures]),
      current_filter: new Variant('(sa(us))', pictures),
      choices: new Variant('a(ssa(ss)s)', [['size', 'Size', [], 'big']]),
    });
    expect(ask.mock.lastCall?.[0]).toEqual({
      app: 'org.example.Tea',
      title: 'Pick a tea',
      purpose: 'open',
      multiple: true,
      folder: '/home/me',
      action: 'Pour',
      filter: 1,
      filters: [
        { name: 'All', rules: [{ by: 'name', value: '*' }] },
        {
          name: 'Pictures',
          rules: [
            { by: 'type', value: 'image/*' },
            { by: 'name', value: '*.[jJ]pg' },
          ],
        },
      ],
    });
    expect(reply).toEqual([
      0,
      {
        uris: ['file:///home/me/a%20b.png'],
        choices: [['size', 'big']],
        current_filter: pictures,
        writable: true,
      },
    ]);
  });

  it('proposes the name of a file to save, and never a place in it', async () => {
    ask.mockResolvedValue(null);
    expect(await call('SaveFile', { current_name: new Variant('s', '../../etc/x') })).toEqual([
      1,
      {},
    ]);
    expect(ask.mock.lastCall?.[0]).toMatchObject({ purpose: 'save', name: 'x' });
    await call('SaveFile', { current_file: new Variant('ay', bytes('/home/me/чай.txt')) });
    expect(ask.mock.lastCall?.[0]).toMatchObject({ folder: '/home/me', name: 'чай.txt' });
  });

  it('puts many files into one folder', async () => {
    ask.mockResolvedValue({ paths: ['/home/me'] });
    const files = new Variant('aay', [bytes('a.txt'), bytes('../b.txt')]);
    const [, results] = await call('SaveFiles', { files });
    expect(ask.mock.lastCall?.[0].purpose).toBe('folder');
    expect(results).toMatchObject({ uris: ['file:///home/me/a.txt', 'file:///home/me/b.txt'] });
  });

  it('goes away when the program does not want it any more', async () => {
    ask.mockImplementation(
      (_, signal) =>
        new Promise((resolve) => signal.addEventListener('abort', () => resolve(null))),
    );
    const reply = call('OpenFile');
    await vi.waitFor(() => expect(ask).toHaveBeenCalled());
    await bus.call({
      path: HANDLE,
      interface: 'org.freedesktop.impl.portal.Request',
      member: 'Close',
      signature: '',
      body: [],
    });
    expect(await reply).toEqual([1, {}]);
  });

  it('says that it failed', async () => {
    ask.mockRejectedValue(new Error('no screen'));
    expect(await call('OpenFile')).toEqual([2, {}]);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('no screen'));
  });
});

describe('the look for other programs', () => {
  it('has the accent that the shell shows', () => {
    const accent = (wishes: object) => lookOf({ ...WISHES, dark: false, ...wishes }).accent;
    expect(accent({ tintColors: false })).toEqual([0, 136 / 255, 1]);
    expect(accent({ wallpaper: 'dawn' })).not.toEqual(accent({ tintColors: false }));
    expect(accent({ wallpaper: 'dawn' })).not.toEqual(accent({ wallpaper: 'yuzu' }));
  });

  it('is told when asked, and when it changes', async () => {
    let look = lookOf({ ...WISHES, dark: false });
    const listeners = new Set<() => void>();
    await openLookPortal({
      bus: client,
      state: () => look,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    });
    const { body } = await bus.call({
      path: PATH,
      interface: 'org.freedesktop.impl.portal.Settings',
      member: 'ReadAll',
      signature: 'as',
      body: [['org.freedesktop.*']],
    });
    expect(plain(body?.[0])).toEqual({
      'org.freedesktop.appearance': {
        'color-scheme': 2,
        'accent-color': look.accent,
        contrast: 0,
      },
    });
    const { body: wmBody } = await bus.call({
      path: PATH,
      interface: 'org.freedesktop.impl.portal.Settings',
      member: 'ReadOne',
      signature: 'ss',
      body: ['org.gnome.desktop.wm.preferences', 'button-layout'],
    });
    expect(plain(wmBody?.[0])).toBe('close,minimize,maximize:');
    const { body: ifaceBody } = await bus.call({
      path: PATH,
      interface: 'org.freedesktop.impl.portal.Settings',
      member: 'ReadAll',
      signature: 'as',
      body: [['org.gnome.desktop.interface']],
    });
    expect(plain(ifaceBody?.[0])).toEqual({
      'org.gnome.desktop.interface': {
        'color-scheme': 'prefer-light',
        'accent-color': 'blue',
        'font-name': `${WISHES.fonts.ui} 10`,
        'monospace-font-name': `${WISHES.fonts.mono} 10`,
        'enable-animations': true,
      },
    });
    look = { ...look, dark: true };
    for (const listener of listeners) listener();
    await vi.waitFor(() => {
      const told = bus.received.filter(({ member }) => member === 'SettingChanged');
      expect(told.map((message) => (message.body ?? []).map(plain))).toEqual([
        ['org.freedesktop.appearance', 'color-scheme', 1],
        ['org.gnome.desktop.interface', 'color-scheme', 'prefer-dark'],
      ]);
    });
  });
});

describe('a file that another program wants to be shown', () => {
  it('is shown in its folder with those beside it, and what is no file here is not', async () => {
    const show = vi.fn();
    const stop = await openReveal({ bus: client, show });
    const ask = (member: string, uris: readonly string[]) =>
      bus.call({
        path: '/org/freedesktop/FileManager1',
        interface: 'org.freedesktop.FileManager1',
        member,
        signature: 'ass',
        body: [uris, ''],
      });
    await ask('ShowItems', [
      'file:///home/yuzu/Tea%20List.txt',
      'https://example.org/a',
      'file:///home/yuzu/Pictures/',
      'file:///tmp/a',
    ]);
    expect(show.mock.calls).toEqual([
      ['/home/yuzu', ['/home/yuzu/Tea List.txt', '/home/yuzu/Pictures']],
      ['/tmp', ['/tmp/a']],
    ]);
    show.mockClear();
    await ask('ShowFolders', ['file:///home/yuzu/Pictures']);
    expect(show.mock.calls).toEqual([['/home/yuzu/Pictures']]);
    stop();
  });
});

describe('patterns of names', () => {
  it('are those that shells have', () => {
    expect(matcherOf('*.[jJ]pg')('a.Jpg')).toBe(true);
    expect(matcherOf('a?c.txt')('abc.txt')).toBe(true);
    expect(matcherOf('[a')('[a')).toBe(true);
    expect(matcherOf('*.txt')('a.txt.gz')).toBe(false);
  });

  it('come from the kinds of files that the computer knows', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'yuzu-kinds-'));
    try {
      await mkdir(join(folder, 'mime'));
      const globs = '50:image/png:*.png\n50:image/jpeg:*.jpg\n50:text/plain:*.txt\n';
      await writeFile(join(folder, 'mime/globs2'), globs);
      const env = { HOME: folder, XDG_DATA_HOME: folder, XDG_DATA_DIRS: folder };
      const found = await patternsOf(env, ['image/*']);
      expect(new Set(found.get('image/*'))).toEqual(new Set(['*.png', '*.jpg']));
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});

it('is listed for the portal under the names it answers by', async () => {
  const share = fileURLToPath(new URL('../share/xdg-desktop-portal/', import.meta.url));
  const listed = await readdir(join(share, 'portals'));
  const preferred = await readFile(join(share, 'yuzuos-portals.conf'), 'utf8');
  const sources = ['portal.ts', 'privacy/portal.ts'].map((file) =>
    readFile(new URL(`../src/services/${file}`, import.meta.url), 'utf8'),
  );
  const source = (await Promise.all(sources)).join('');
  for (const file of listed) {
    const text = await readFile(join(share, 'portals', file), 'utf8');
    const name = /^DBusName=(.+)$/m.exec(text)?.[1] ?? '';
    expect(source).toContain(`'${name}'`);
    expect(preferred).toContain(`=${file.replace('.portal', '')}`);
  }
});
