/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createValue, SETTINGS } from '@kgx/desktop';
import { PROGRAMS } from '@kgx/desktop/programs';
import { createFakeCompositor } from '@kgx/spaces/fake';
import { LocalFiles } from '@kgx/yuzu-host/node';
import { parseManifest } from '@kgx/yuzu-registry';
import { programsAt } from './fixtures/programs.js';
import { createApps } from '../src/apps/port.js';
import { IconThemes } from '../src/apps/theme.js';
import { openComputer } from '../src/programs/computer.js';
import { appIdOf, FILES, programOf, TERMINAL } from '../src/programs/names.js';

const SOURCES = fileURLToPath(new URL('../programs', import.meta.url));
const report = vi.fn();
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'yuzuos-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
  vi.clearAllMocks();
});

/** A bundle as the build makes it, without a program in it. */
async function bundleOf(name: string): Promise<void> {
  const manifest = parseManifest(await readFile(join(SOURCES, name, 'Yuzu.toml'), 'utf8'));
  const resources = join(folder, `system/${manifest.name}.app/Contents/Resources`);
  await mkdir(join(resources, 'app'), { recursive: true });
  await copyFile(join(SOURCES, name, 'Yuzu.toml'), join(resources, 'Yuzu.toml'));
  await writeFile(join(resources, 'app/main.js'), '');
  await writeFile(join(resources, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
}

describe('the programs of the shell', () => {
  it('are bundles of the system, each once, as the page has them', async () => {
    const manifests = await Promise.all(
      (await readdir(SOURCES, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map(async ({ name }) =>
          parseManifest(await readFile(join(SOURCES, name, 'Yuzu.toml'), 'utf8')),
        ),
    );
    expect(manifests.map(({ id }) => programOf(id)).toSorted()).toEqual(
      PROGRAMS.map(({ id }) => id).toSorted(),
    );
    // On a page they are from the catalogue, and look the same.
    for (const { id, name, keywords, window } of manifests) {
      const program = PROGRAMS.find((item) => appIdOf(item.id) === id);
      expect({ name, keywords }).toEqual({ name: program?.name, keywords: program?.keywords });
      const { width, height, limits } = program ?? {};
      // They draw their own title, and only the bundle has to say how high it is.
      const { title, ...size } = window;
      expect(title, id).toBeGreaterThan(0);
      expect(size).toEqual({ width, height, ...limits });
    }
  });

  it('keeps Files alive from the start, starts it anew, and never quits it', async () => {
    const log = join(folder, 'log');
    await bundleOf('files');
    await bundleOf('terminal');
    await mkdir(join(folder, 'bin'));
    await writeFile(
      join(folder, 'bin/yuzu-host'),
      `#!/bin/sh\necho "$$ $*" >> '${log}'\nsleep 30\n`,
      { mode: 0o755 },
    );
    await mkdir(join(folder, '.local/share/applications'), { recursive: true });
    await writeFile(
      join(folder, '.local/share/applications/top.desktop'),
      '[Desktop Entry]\nType=Application\nName=Top\nExec=top -d 1\nTerminal=true\n',
    );
    const registry = await programsAt(folder, { system: join(folder, 'system') });
    const compositor = createFakeCompositor({ width: 1280, height: 800 });
    const env = { HOME: folder, PATH: process.env.PATH };
    const connected = new Set<string>();
    const changed = new Set<() => void>();
    const opened = vi.fn((id: string, _files: readonly string[]) => connected.has(id));
    const apps = createApps({
      registry,
      bundled: {
        link: {
          path: '/none',
          token: (id) => id,
          open: opened,
          quit: () => false,
          onChange: (listener) => {
            changed.add(listener);
            return () => changed.delete(listener);
          },
        },
        hub: {
          look: () => ({ menus: [], badge: null, progress: null }),
          onLook: () => () => undefined,
          select: vi.fn(),
          setApps: vi.fn(),
        },
      },
      compositor,
      icons: { icon: async () => null },
      themes: new IconThemes(env),
      env,
      report,
      commands: join(folder, 'bin'),
    });
    const connect = (id: string): void => {
      connected.add(id);
      for (const listener of changed) listener();
    };
    apps.keepDesktop();
    expect(apps.desktopApp).toBe(FILES);
    expect(apps.state().running).toEqual([FILES]);
    const lines = async () => (await readFile(log, 'utf8')).trim().split('\n');
    await vi.waitFor(async () => expect(await lines()).toHaveLength(1), 10_000);
    expect((await lines())[0]).toMatch(/^\d+ .*Files\.app --wait$/);
    apps.quit(FILES);
    expect(apps.state().running).toEqual([FILES]);

    // What is asked of it while it starts is told once it is there, in the same order.
    apps.launch(FILES);
    apps.open(FILES, ['/a']);
    opened.mockClear();
    connect(FILES);
    expect(opened.mock.calls).toEqual([
      [FILES, []],
      [FILES, ['/a']],
    ]);

    // It ends by itself after a while, and comes back.
    connected.clear();
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    process.kill(Number((await lines())[0]?.split(' ')[0]));
    await vi.waitFor(async () => expect(await lines()).toHaveLength(2), 10_000);
    later.mockRestore();
    connect(FILES);
    // It is asked for a window, not started a third time.
    apps.launch(FILES);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await lines()).toHaveLength(2);

    // A program without windows runs in the terminal.
    apps.launch('top');
    await vi.waitFor(async () => expect(await lines()).toHaveLength(3), 10_000);
    expect((await lines())[2]).toMatch(/Terminal\.app \S+ -- top -d 1$/);
    expect(apps.state().running).toEqual([FILES, TERMINAL].toSorted());
    apps.stop();
    process.kill(Number((await lines())[2]?.split(' ')[0]));
    await registry.close();
  });

  it('shows the icons of the shell in its programs', async () => {
    const registry = await programsAt(folder);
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
  await bundleOf('files');
  await bundleOf('notes');
  const shell = { open: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) };
  await writeFile(join(folder, 'a.txt'), 'text');
  const { disk, first, places, volumes, session, close } = await openComputer({
    env: { HOME: folder, XDG_DATA_DIRS: '/nowhere', XDG_RUNTIME_DIR: folder },
    home: folder,
    bundles: join(folder, 'system'),
    fs: new LocalFiles({ home: folder, report }),
    shell,
    system: null,
    settings: { ...createValue(SETTINGS), change: vi.fn() },
    report,
  });
  const { signal } = new AbortController();
  const list = async (id: string) => (await disk.list(id, { signal })).entries;
  expect(first).toBe(folder);
  expect(places[0]?.items.map(({ id }) => id)).toContain(join(folder, 'Music'));
  expect((await list('Applications')).map(({ id }) => id)).toContain(`app/${FILES}`);
  const file = (await list(folder)).find(({ name }) => name === 'a.txt');
  if (!file) throw new Error('The file is missing.');
  expect((await disk.openers?.(file))?.[0]).toEqual({ id: appIdOf('notes'), name: 'Notes' });
  session.change({ hidden: true });
  const saved = await readFile(join(folder, '.local/state/yuzuos/files.json'), 'utf8');
  expect(JSON.parse(saved)).toMatchObject({ hidden: true });
  expect((await list(folder)).map(({ name }) => name)).toContain('.local');
  expect(volumes.state().every(({ path }) => path !== '/')).toBe(true);
  await close();
});
