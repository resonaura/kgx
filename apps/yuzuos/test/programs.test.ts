/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createValue, SETTINGS, type SettingsPort } from '@kgx/desktop';
import { PROGRAMS } from '@kgx/desktop/programs';
import { DBusConnection } from '@kgx/platform-desktop';
import { createFakeCompositor } from '@kgx/spaces/fake';
import { parseManifest } from '@kgx/yuzu-registry';
import { fakeBus, type FakeBus } from '../../../packages/platform/desktop/test/dbus/daemon.js';
import { commandOf } from '../src/apps/entry.js';
import { readApps } from '../src/apps/folders.js';
import { createApps } from '../src/apps/port.js';
import { IconThemes } from '../src/apps/theme.js';
import { openDisk } from '../src/programs/disk.js';
import { appIdOf, FILES, programOf } from '../src/programs/names.js';
import { activate, pathOf } from '../src/services/activation.js';
import { openSettings, shareSettings } from '../src/services/settings.js';

const SOURCES = fileURLToPath(new URL('../programs', import.meta.url));
const SHARE = fileURLToPath(new URL('../share', import.meta.url));
const report = vi.fn();
const signal = new AbortController().signal;
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'yuzuos-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('the programs of the shell', () => {
  it('are programs of the system, each once: with an entry or in a bundle', async () => {
    const entries = await readApps({ HOME: folder, XDG_DATA_DIRS: '/nowhere' }, [SHARE]);
    for (const entry of entries) {
      expect(commandOf(entry)).toEqual(['yuzuos-program', programOf(entry.id)]);
    }
    const manifests = await Promise.all(
      (await readdir(SOURCES)).map(async (name) =>
        parseManifest(await readFile(join(SOURCES, name, 'Yuzu.toml'), 'utf8')),
      ),
    );
    expect([...entries, ...manifests].map(({ id }) => programOf(id)).toSorted()).toEqual(
      PROGRAMS.map(({ id }) => id).toSorted(),
    );
    // On a page they are from the catalogue, and look the same.
    for (const { id, name, keywords, window } of manifests) {
      const program = PROGRAMS.find((item) => appIdOf(item.id) === id);
      expect({ name, keywords }).toEqual({ name: program?.name, keywords: program?.keywords });
      const { width, height, limits } = program ?? {};
      expect(window).toEqual({ width, height, ...limits });
    }
  });

  it('keeps Files alive from the start, starts it anew, and never quits it', async () => {
    const entries = await readApps({ HOME: folder, XDG_DATA_DIRS: '/nowhere' }, [SHARE]);
    const log = join(folder, 'log');
    await mkdir(join(folder, 'bin'));
    await writeFile(
      join(folder, 'bin/yuzuos-program'),
      `#!/bin/sh\necho "$$ $*" >> '${log}'\nsleep 30\n`,
      {
        mode: 0o755,
      },
    );
    const compositor = createFakeCompositor({ width: 1280, height: 800 });
    const env = { HOME: folder, PATH: process.env.PATH };
    const apps = createApps({
      entries,
      compositor,
      icons: { icon: async () => null },
      themes: new IconThemes(env),
      env,
      report,
      commands: join(folder, 'bin'),
      activate: async () => true,
    });
    apps.keepDesktop();
    expect(apps.desktopApp).toBe(FILES);
    expect(apps.state().running).toEqual([FILES]);
    const lines = async () => (await readFile(log, 'utf8')).trim().split('\n');
    await vi.waitFor(async () => expect(await lines()).toHaveLength(1), 10_000);
    expect((await lines())[0]).toMatch(/^\d+ files --wait$/);
    apps.quit(FILES);
    expect(apps.state().running).toEqual([FILES]);

    // It ends by itself after a while, and comes back.
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    process.kill(Number((await lines())[0]?.split(' ')[0]));
    await vi.waitFor(async () => expect(await lines()).toHaveLength(2), 10_000);
    later.mockRestore();
    // It is asked for a window, not started a third time.
    apps.launch(FILES);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await lines()).toHaveLength(2);
    apps.stop();
  });

  it('shows the icons of the shell in its programs', async () => {
    const entries = await readApps({ HOME: folder, XDG_DATA_DIRS: '/nowhere' }, [SHARE]);
    const apps = createApps({
      entries,
      compositor: createFakeCompositor({ width: 1280, height: 800 }),
      icons: { icon: async () => null },
      themes: new IconThemes({ HOME: folder }),
      env: { HOME: folder },
      report,
    });
    const look = { appearance: 'clear', tint: 'automatic', dark: false } as const;
    expect(apps.icon(appIdOf('clock'), look)).toMatchObject({
      glass: true,
      live: expect.any(Function),
    });
    apps.stop();
  });
});

describe('between the shell and its programs', () => {
  let bus: FakeBus;
  let client: DBusConnection;
  let names: Record<string, boolean>;
  beforeEach(async () => {
    bus = await fakeBus();
    names = {};
    bus.daemon = ({ member = '', body = [] }) => {
      if (member === 'NameHasOwner') {
        return { signature: 'b', body: [names[String(body[0])] === true] };
      }
      if (member === 'RequestName') return { signature: 'u', body: [1] };
      if (member === 'Get') {
        const wishes = { ...SETTINGS.wishes, dark: true };
        return { signature: 's', body: [JSON.stringify({ ...SETTINGS, wishes })] };
      }
      return { signature: '', body: [] };
    };
    const socket = connect({ path: bus.path });
    await new Promise((resolve) => socket.once('connect', resolve));
    client = await DBusConnection.connect(socket, 1000);
  });
  afterEach(async () => {
    client.close();
    await bus.close();
  });

  it('asks a program that runs for a window', async () => {
    expect(await activate(client, FILES)).toBe(false);
    names[FILES] = true;
    expect(await activate(client, FILES)).toBe(true);
    expect(bus.received.at(-1)).toMatchObject({ member: 'Activate', path: pathOf(FILES) });
  });

  it('tells a program the settings, and takes its changes to the shell', async () => {
    const { port, stop } = await openSettings(client, report);
    expect(port.state().wishes.dark).toBe(true);
    bus.signal({
      sender: ':1.5',
      path: '/com/kazumigx/YuzuOS',
      interface: 'com.kazumigx.YuzuOS.Settings',
      member: 'Changed',
      signature: 's',
      body: ['{"spaces":{"gap":20}}'],
    });
    await vi.waitFor(() => expect(port.state().spaces.gap).toBe(20));
    port.change({ wishes: { dark: false } });
    await vi.waitFor(() =>
      expect(bus.received.at(-1)).toMatchObject({
        member: 'Change',
        body: ['{"wishes":{"dark":false}}'],
      }),
    );
    stop();
  });

  it('sends each change of the shell to its programs', async () => {
    const state = createValue(SETTINGS);
    const port: SettingsPort = { ...state, change: vi.fn() };
    const stop = await shareSettings(client, port);
    state.set((before) => ({ ...before, desktop: { ...before.desktop, name: 'Work' } }));
    await vi.waitFor(() => expect(bus.received.at(-1)).toMatchObject({ member: 'Changed' }));
    stop();
  });
});

describe('the files of the computer', () => {
  const disk = () => openDisk({ trash: join(folder, 'Trash'), open: vi.fn() });
  const names = async (at: string) =>
    (await disk().list(at, { signal })).entries.map(({ name }) => name).toSorted();

  it('shows a folder with the way to it, and not what is hidden', async () => {
    await writeFile(join(folder, 'a.txt'), 'one');
    await writeFile(join(folder, '.secret'), '');
    await mkdir(join(folder, 'Garden'));
    const { path, entries } = await disk().list(folder, { signal });
    expect(path[0]?.id).toBe('/');
    expect(path.at(-1)?.id).toBe(folder);
    expect(entries.map(({ name, type }) => [name, type]).toSorted()).toEqual([
      ['Garden', 'directory'],
      ['a.txt', 'file'],
    ]);
    await expect(disk().list(join(folder, 'none'), { signal })).rejects.toMatchObject({
      code: 'notFound',
    });
  });

  it('never writes over another file', async () => {
    const [a, b] = [join(folder, 'a.txt'), join(folder, 'b.txt')];
    await writeFile(a, 'one');
    await writeFile(b, 'two');
    const { execute } = disk();
    await expect(execute?.({ type: 'rename', id: a, name: 'b.txt' }, signal)).rejects.toMatchObject(
      {
        code: 'conflict',
      },
    );
    await execute?.({ type: 'duplicate', id: a }, signal);
    expect(await names(folder)).toEqual(['a copy.txt', 'a.txt', 'b.txt']);
    expect(await readFile(b, 'utf8')).toBe('two');
    await mkdir(join(folder, 'in'));
    await expect(
      execute?.({ type: 'move', id: folder, parentId: join(folder, 'in') }, signal),
    ).rejects.toMatchObject({ code: 'invalidDestination' });
  });

  it('throws away into the wastebasket and brings back from it', async () => {
    const file = join(folder, 'Übung 1.txt');
    await writeFile(file, 'text');
    const { execute } = disk();
    const gone = await execute?.({ type: 'trash', id: file }, signal);
    expect(await names(folder)).toEqual(['Trash']);
    expect(await readdir(join(folder, 'Trash/info'))).toEqual(['Übung 1.txt.trashinfo']);
    await execute?.({ type: 'restore', id: gone?.id ?? '' }, signal);
    expect(await readFile(file, 'utf8')).toBe('text');
    expect(await readdir(join(folder, 'Trash/info'))).toEqual([]);
  });
});
