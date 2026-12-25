/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openRegistry, TakenError, type Registry, type RegistryOptions } from '../src/node.js';

let home: string;
let registry: Registry;
const report = vi.fn();
const put = async (file: string, text: string | Uint8Array = ''): Promise<string> => {
  const path = join(home, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
  return path;
};
const bundle = async (at: string, id: string, version = '1.0.0', main = 'x'): Promise<string> => {
  const name = basename(at, '.app');
  await put(
    `${at}/Contents/Resources/Yuzu.toml`,
    `id = "${id}"\nname = "${name}"\nversion = "${version}"\nhost = 1\nmain = "main.js"\n`,
  );
  await put(`${at}/Contents/Resources/main.js`, main);
  return join(home, at);
};
const entry = (name: string, more = ''): string =>
  `[Desktop Entry]\nType=Application\nName=${name}\nExec=x %U\n${more}`;
const trash = async (path: string): Promise<void> => {
  const bin = await mkdtemp(join(home, 'trash-'));
  await rename(path, join(bin, basename(path)));
};
const open = async (more: Partial<RegistryOptions> = {}): Promise<Registry> => {
  registry = await openRegistry({
    env: { HOME: home, XDG_DATA_DIRS: join(home, 'usr/share') },
    system: join(home, 'system'),
    share: [join(home, 'own')],
    cache: join(home, 'cache'),
    trusted: join(home, 'state/trusted.json'),
    trash,
    report,
    ...more,
  });
  return registry;
};
const names = (): readonly string[] =>
  registry.state().programs.map(({ name, origin }) => `${name}: ${origin}`);
const zip = (from: string, to: string): string => {
  const file = join(home, to);
  execFileSync('/usr/bin/env', ['zip', '-qry', file, '.'], { cwd: join(home, from) });
  return file;
};

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'registry-')));
});
afterEach(async () => {
  await registry.close();
  await rm(home, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('the registry', () => {
  it('gathers programs from every place, and tells what can be removed', async () => {
    await bundle('system/Clock.app', 'org.yuzu.clock');
    await bundle('Applications/Tea.app', 'org.example.tea');
    await bundle('Applications/False.app', 'org.yuzu.clock');
    await put('own/applications/org.yuzu.files.desktop', entry('Files'));
    await put('usr/share/applications/edit.desktop', entry('Edit', 'Categories=Utility;'));
    await put('.local/share/applications/page.desktop', entry('Page'));
    await put(
      '.local/share/flatpak/exports/share/applications/org.example.Maps.desktop',
      entry('Maps', 'X-Flatpak=org.example.Maps\n'),
    );
    await open({ backends: { flatpak: { remove: vi.fn() } } });
    expect(names()).toEqual([
      'Clock: system',
      'Edit: package',
      'Files: system',
      'Maps: flatpak',
      'Page: entry',
      'Tea: bundle',
    ]);
    const removable = registry.state().programs.filter((one) => one.removable);
    expect(removable.map(({ name }) => name)).toEqual(['Maps', 'Page', 'Tea']);
    await vi.waitFor(() =>
      expect(registry.state().programs.find(({ name }) => name === 'Tea')?.size).toBeGreaterThan(
        50,
      ),
    );
    expect(await readFile(join(home, 'cache/sizes.json'), 'utf8')).toContain('Tea.app');
  });

  it('hears of programs that come and go, also of the first one', async () => {
    await open();
    expect(names()).toEqual([]);
    const heard = vi.fn();
    registry.subscribe(heard);
    await bundle('Applications/Tea.app', 'org.example.tea');
    await vi.waitFor(() => expect(names()).toEqual(['Tea: bundle']), 6000);
    await rm(join(home, 'Applications/Tea.app'), { recursive: true });
    await vi.waitFor(() => expect(names()).toEqual([]), 6000);
    expect(heard).toHaveBeenCalled();
  });

  it('installs from a folder and from an archive, and replaces only when it may', async () => {
    await open();
    const first = await registry.install(await bundle('from/Tea.app', 'org.example.tea'));
    expect(first.path).toBe(join(home, 'Applications/Tea.app'));
    await bundle('new/Tea 2/Tea.app', 'org.example.tea', '2.0.0');
    const file = zip('new', 'tea.zip');
    await expect(registry.install(file)).rejects.toBeInstanceOf(TakenError);
    expect(registry.state().programs[0]?.version).toBe('1.0.0');
    const second = await registry.install(file, { replace: true });
    expect([second.version, second.path]).toEqual(['2.0.0', first.path]);
    expect((await readdir(home)).filter((name) => name.startsWith('trash-'))).toHaveLength(1);
    // Nothing half done stays.
    expect(await readdir(join(home, 'Applications'))).toEqual(['Tea.app']);
    await registry.remove('org.example.tea');
    expect(names()).toEqual([]);
  });

  it('refuses what is no program, what leads out, and the name of the system', async () => {
    await bundle('system/Clock.app', 'org.yuzu.clock');
    await open();
    await put('text/readme.txt');
    await expect(registry.install(zip('text', 'text.zip'))).rejects.toThrow('no program');
    await expect(registry.install(join(home, 'text/readme.txt'))).rejects.toThrow('no program');
    await bundle('two/A.app', 'org.example.a');
    await bundle('two/B.app', 'org.example.b');
    await expect(registry.install(zip('two', 'two.zip'))).rejects.toThrow('more than one');
    const false_ = await bundle('from/Clock.app', 'org.yuzu.clock');
    await expect(registry.install(false_)).rejects.toThrow('part of the system');
    const bad = await bundle('bad/Bad.app', 'org.example.bad');
    await symlink('/etc', join(bad, 'Contents/etc'));
    await expect(registry.install(bad)).rejects.toThrow('leads out');
    await expect(registry.install(zip('bad', 'bad.zip'))).rejects.toThrow();
    expect(await readdir(join(home, 'Applications'))).toEqual([]);
    await expect(registry.remove('org.yuzu.clock')).rejects.toThrow('cannot be removed');
  });

  it('starts a program from elsewhere only once it is allowed, and asks anew for another', async () => {
    await bundle('system/Clock.app', 'org.yuzu.clock');
    await open();
    const [clock] = registry.state().programs;
    expect(clock && (await registry.trusts(clock))).toBe(true);
    const tea = await registry.install(await bundle('from/Tea.app', 'org.example.tea'));
    expect(await registry.trusts(tea)).toBe(false);
    await registry.trust(tea);
    expect(await registry.trusts(tea)).toBe(true);
    registry.close();
    await open();
    expect(await registry.trusts(tea)).toBe(true);
    await put('Applications/Tea.app/Contents/Resources/main.js', 'something else');
    expect(await registry.trusts(tea)).toBe(false);
  });
});

const tools = spawnSync('mksquashfs', ['-version']).error === undefined;
/** The head of a program for 64 bits without sections, and the mark of an AppImage. */
const head = (): Buffer => {
  const bytes = Buffer.alloc(64);
  bytes.write('\x7fELF', 0, 'latin1');
  bytes[4] = 2;
  bytes.write('AI\x02', 8, 'latin1');
  bytes.writeBigUInt64LE(64n, 0x28);
  return bytes;
};

describe('an AppImage', () => {
  it.skipIf(!tools)('shows its own name and icon without being run', async () => {
    await put('inside/org.example.Draw.desktop', entry('Draw', 'Icon=draw\nMimeType=image/png;'));
    await put('inside/usr/share/icons/draw.png', 'PNG');
    await symlink('usr/share/icons/draw.png', join(home, 'inside/draw.png'));
    await put('inside/AppRun', '#!/bin/sh\nexit 1\n');
    const disk = join(home, 'disk');
    execFileSync('mksquashfs', [join(home, 'inside'), disk, '-quiet', '-no-progress']);
    const file = await put('Draw-1.2.AppImage', Buffer.concat([head(), await readFile(disk)]));
    await chmod(file, 0o644);
    await open();
    const program = await registry.install(file);
    expect(report).not.toHaveBeenCalled();
    expect(program).toMatchObject({
      id: 'org.example.Draw',
      name: 'Draw',
      types: ['image/png'],
      origin: 'image',
      removable: true,
      exec: `"${join(home, 'Applications/Draw-1.2.AppImage')}" %U`,
    });
    expect(await readFile(program.icon ?? '', 'utf8')).toBe('PNG');
    expect(await registry.trusts(program)).toBe(false);
  });

  it('is still there without a look inside, and another file is none', async () => {
    await put('Applications/Old Thing.AppImage', head());
    await put('Applications/None.AppImage', 'text');
    await open();
    expect(registry.state().programs.map(({ id, name }) => [id, name])).toEqual([
      ['Old-Thing', 'Old Thing'],
    ]);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('None.AppImage'));
  });
});
