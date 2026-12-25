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
import { commandOf, parseManifest } from '@kgx/yuzu-registry';
import { fakeBus, type FakeBus } from '../../../packages/platform/desktop/test/dbus/daemon.js';
import { programsAt } from './fixtures/programs.js';
import { createApps } from '../src/apps/port.js';
import { IconThemes } from '../src/apps/theme.js';
import { openComputer } from '../src/programs/computer.js';
import { appIdOf, FILES, programOf } from '../src/programs/names.js';
import { activate, answer, pathOf } from '../src/services/activation.js';
import { askRemoval, askShell, sharePrograms } from '../src/services/programs.js';
import { openSettings, shareSettings } from '../src/services/settings.js';

const SOURCES = fileURLToPath(new URL('../programs', import.meta.url));
const SHARE = fileURLToPath(new URL('../share', import.meta.url));
const report = vi.fn();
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
    const registry = await programsAt(folder, { share: [SHARE] });
    const entries = registry.state().programs;
    await registry.close();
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
    const registry = await programsAt(folder, { share: [SHARE] });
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
      registry,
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
    await registry.close();
  });

  it('shows the icons of the shell in its programs', async () => {
    const registry = await programsAt(folder, { share: [SHARE] });
    const apps = createApps({
      registry,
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
    await registry.close();
  });
});

it('puts Files together from the parts of this computer', async () => {
  await writeFile(join(folder, 'a.txt'), 'text');
  const { disk, first, places, volumes, session, close } = await openComputer({
    env: { HOME: folder, XDG_DATA_DIRS: '/nowhere', XDG_RUNTIME_DIR: folder },
    home: folder,
    session: null,
    system: null,
    settings: { ...createValue(SETTINGS), change: vi.fn() },
    report,
  });
  const { signal } = new AbortController();
  const list = async (id: string) => (await disk.list(id, { signal })).entries;
  expect(first).toBe(folder);
  expect(places[0]?.items.map(({ id }) => id)).toContain(join(folder, 'Music'));
  expect((await list('Applications')).map(({ id }) => id)).toContain(`app/${FILES}`);
  const [file] = await list(folder);
  if (!file) throw new Error('The file is missing.');
  expect((await disk.openers?.(file))?.[0]).toEqual({ id: appIdOf('notes'), name: 'Notes' });
  session.change({ hidden: true });
  const saved = await readFile(join(folder, '.local/state/yuzuos/files.json'), 'utf8');
  expect(JSON.parse(saved)).toMatchObject({ hidden: true });
  expect((await list(folder)).map(({ name }) => name)).toContain('.local');
  expect(volumes.state().every(({ path }) => path !== '/')).toBe(true);
  await close();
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
    await activate(client, FILES, ['/home/a b']);
    expect(bus.received.at(-1)).toMatchObject({
      member: 'Open',
      body: [['file:///home/a%20b'], new Map()],
    });
  });

  it('is asked for windows and for files', async () => {
    const open = vi.fn();
    expect(await answer(client, FILES, open)).toBe(true);
    const call = { path: pathOf(FILES), interface: 'org.freedesktop.Application' };
    await bus.call({ ...call, member: 'Activate', signature: 'a{sv}', body: [new Map()] });
    const body = [['file:///home/a%20b', 'https://example.org'], new Map()];
    await bus.call({ ...call, member: 'Open', signature: 'asa{sv}', body });
    expect(open.mock.calls).toEqual([[[]], [['/home/a b']]]);
  });

  it('asks the shell for a program, and knows when there is none', async () => {
    expect(await askShell(client, 'editor', ['/a'])).toBe(false);
    names['com.kazumigx.YuzuOS'] = true;
    expect(await askShell(client, 'editor', ['/a'])).toBe(true);
    expect(bus.received.at(-1)).toMatchObject({ member: 'Open', body: ['editor', ['/a']] });
    const open = vi.fn();
    const remove = vi.fn();
    const stop = sharePrograms(client, { open, remove });
    await bus.call({
      path: '/com/kazumigx/YuzuOS/Programs',
      interface: 'com.kazumigx.YuzuOS.Programs',
      member: 'Open',
      signature: 'sas',
      body: ['editor', ['/a']],
    });
    expect(open).toHaveBeenCalledWith('editor', ['/a']);
    expect(await askRemoval(client, 'editor')).toBe(true);
    expect(bus.received.at(-1)).toMatchObject({ member: 'Remove', body: ['editor'] });
    await bus.call({
      path: '/com/kazumigx/YuzuOS/Programs',
      interface: 'com.kazumigx.YuzuOS.Programs',
      member: 'Remove',
      signature: 's',
      body: ['editor'],
    });
    expect(remove).toHaveBeenCalledWith('editor');
    stop();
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
