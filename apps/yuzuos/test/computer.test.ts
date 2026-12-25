/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { StrangeServerError } from '@kgx/desktop';
import type { FileSystemAdapter } from '@kgx/ui';
import { openFiles } from '@kgx/yuzu-files';
import type { AppInfo } from '@kgx/yuzu-host';
import { LocalFiles } from '@kgx/yuzu-host/node';
import { fakeBus, type FakeBus } from '../../../packages/platform/desktop/test/dbus/daemon.js';
import { userPlaces } from '../src/apps/folders.js';
import { openAssociations, parseGlobs, withLine } from '../src/apps/mime.js';
import { Service } from '../src/services/bus.js';
import { addressOf, runGio, shareOf } from '../src/services/shares.js';
import { openVolumes } from '../src/services/volumes.js';

const signal = new AbortController().signal;
const report = vi.fn();
let home: string;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'yuzuos-home-'));
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
  vi.clearAllMocks();
});
const put = async (path: string, text: string | Uint8Array): Promise<string> => {
  const file = join(home, path);
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, text);
  return file;
};
const app = (id: string, ...opens: readonly string[]): AppInfo => ({
  id,
  name: id,
  opens,
  categories: [],
  system: false,
});

describe('which program opens what', () => {
  const env = () => ({ HOME: home, XDG_DATA_DIRS: join(home, 'share'), XDG_CONFIG_DIRS: '/none' });
  const open = (launch = vi.fn(async () => undefined)) =>
    openAssociations({
      env: env(),
      apps: () => [
        app('editor', 'text/plain'),
        app('studio', 'text/x-python'),
        app('viewer', 'image/*'),
      ],
      launch,
    });
  const ids = async (type: string) => (await open().appsFor(type)).map(({ id }) => id);

  it('tells the kind by the patterns of the system, then by what is in the file', async () => {
    await put(
      'share/mime/globs2',
      '# x\n50:application/gzip:*.gz\n50:application/x-compressed-tar:*.tar.gz\n50:text/x-python:*.py\n50:text/x-makefile:makefile\n60:text/x-readme:readme*\n',
    );
    const { typeOf } = open();
    expect(await typeOf('/a/b.PY')).toBe('text/x-python');
    expect(await typeOf('/a/b.gz')).toBe('application/gzip');
    expect(await typeOf('/a/b.tar.gz')).toBe('application/x-compressed-tar');
    expect(await typeOf('/a/Makefile')).toBe('text/x-makefile');
    expect(await typeOf('/a/README.py')).toBe('text/x-readme');
    expect(await typeOf(await put('plain', 'Grüße'))).toBe('text/plain');
    expect(await typeOf(await put('bytes', Uint8Array.of(1, 0, 2)))).toBe(
      'application/octet-stream',
    );
    expect(await typeOf(join(home, 'none'))).toBe('application/octet-stream');
    expect(parseGlobs('50:x/y:*.C:cs')[0]?.test('a.c')).toBe(false);
  });

  it('offers what opens the kind, then what opens the kind above it', async () => {
    await put('share/mime/subclasses', 'text/x-python text/plain\n');
    expect(await ids('text/x-python')).toEqual(['studio', 'editor']);
    expect(await ids('image/png')).toEqual(['viewer']);
    expect(await ids('video/mp4')).toEqual([]);
  });

  it('keeps a choice where all desktops read it, and leaves the rest of the file', async () => {
    const before = '# mine\n[Default Applications]\nimage/png=other.desktop;\n\n[Extra]\na=b\n';
    const file = await put('.config/mimeapps.list', before);
    const { choose, appsFor } = open();
    await Promise.all([choose('text/plain', 'viewer'), choose('text/x-python', 'editor')]);
    expect((await appsFor('text/plain')).map(({ id }) => id)).toEqual(['viewer', 'editor']);
    const text = await readFile(file, 'utf8');
    expect(text).toContain('# mine\n');
    expect(text).toContain('image/png=other.desktop;');
    expect(text).toContain('text/plain=viewer.desktop;');
    expect(text).toContain('[Extra]\na=b\n');
    await choose('text/plain', undefined);
    await expect(choose('text/plain', 'nobody')).rejects.toThrow('no program');
    expect(withLine('', 'A', 'b', 'c')).toBe('[A]\nb=c\n');
    expect(withLine('[A]\nb=c\n', 'A', 'b')).toBe('[A]\n');
  });

  it('does not offer what the person took away', async () => {
    await put('.config/mimeapps.list', '[Removed Associations]\ntext/plain=editor.desktop;\n');
    expect(await ids('text/plain')).toEqual([]);
  });
});

describe('the files of the computer', () => {
  const names = async (files: FileSystemAdapter, at: string) =>
    (await files.list(at, { signal })).entries.map(({ name }) => name).toSorted();
  const open = async () => {
    await put('.config/user-dirs.dirs', 'XDG_MUSIC_DIR="$HOME/Musik"\nXDG_VIDEOS_DIR="$HOME/"\n');
    const places = await userPlaces({ HOME: home }, home);
    expect(places).toEqual({ music: join(home, 'Musik') });
    const launch = vi.fn(async () => undefined);
    const fs = new LocalFiles({ home, places, mounts: async () => [], report });
    const programs: FileSystemAdapter = {
      rootId: 'x',
      list: async () => ({ path: [], entries: [] }),
    };
    const opening = openAssociations({
      env: { HOME: home, XDG_DATA_DIRS: '/none', XDG_CONFIG_DIRS: '/none' },
      apps: () => [app('editor', 'text/plain'), app('viewer')],
      launch,
    });
    return { launch, files: openFiles({ fs, programs, opening }) };
  };
  const run = (
    files: FileSystemAdapter,
    operation: Parameters<NonNullable<typeof files.execute>>[0],
  ) => files.execute?.(operation, signal);

  it('is one folder in all views, from making a file to emptying the trash', async () => {
    const { files } = await open();
    await run(files, { type: 'createDirectory', parentId: home, name: 'In' });
    const made = await run(files, { type: 'createFile', parentId: home, name: 'Übung 1.txt' });
    expect(await names(files, home)).toEqual(['In', 'Übung 1.txt']);
    const id = made?.id ?? '';
    await run(files, { type: 'setTags', id, tags: ['Red'] });
    expect(await names(files, 'tag:Red')).toEqual(['Übung 1.txt']);
    await run(files, { type: 'trash', id });
    const [gone] = (await files.list('Trash', { signal })).entries;
    expect(gone).toMatchObject({ name: 'Übung 1.txt', inTrash: true });
    await run(files, { type: 'restore', id: gone?.id ?? '' });
    await run(files, { type: 'move', id, parentId: join(home, 'In') });
    expect(await names(files, join(home, 'In'))).toEqual(['Übung 1.txt']);
    await run(files, { type: 'undo' });
    expect(await names(files, home)).toEqual(['In', 'Übung 1.txt']);
  });

  it('opens a file with its program, and with another one from then on', async () => {
    const { files, launch } = await open();
    const id = await put('a.txt', 'text');
    const [entry] = (await files.list(home, { signal })).entries;
    if (!entry) throw new Error('The file is missing.');
    await files.open?.(entry, signal);
    await files.setOpener?.(entry, 'viewer');
    await files.open?.(entry, signal);
    expect(launch.mock.calls).toEqual([
      ['editor', [id]],
      ['viewer', [id]],
    ]);
  });
});

describe('servers', () => {
  it('reads their names from the folders of gvfs', () => {
    expect(shareOf('/run/gvfs', 'smb-share:server=nas,share=my%20films,user=ann')).toEqual({
      id: '/run/gvfs/smb-share:server=nas,share=my%20films,user=ann',
      name: 'my films',
      kind: 'network',
      path: '/run/gvfs/smb-share:server=nas,share=my%20films,user=ann',
      ejectable: true,
      address: 'smb://ann@nas/my films',
    });
    expect(shareOf('/run/gvfs', 'sftp:host=box')).toMatchObject({ name: 'box' });
    expect(shareOf('/run/gvfs', 'mtp:host=phone')).toBeNull();
  });

  it('takes addresses of servers only, and no password in them', () => {
    expect(addressOf('ssh://box/srv', { user: 'a b', password: 'x' })).toBe('sftp://a%20b@box/srv');
    expect(() => addressOf('file:///etc')).toThrow('smb://');
    expect(() => addressOf('--help')).toThrow('smb://');
    expect(() => addressOf('smb://a:b@nas/x')).toThrow('its own field');
  });

  it('answers what is asked, once', async () => {
    const command = await put(
      'gio',
      `#!/bin/sh
printf 'User [ann]: '; read user
printf 'Domain [WORKGROUP]: '; read domain
printf 'Password: '; read password
[ "$user/$domain/$password" = 'bo/WORKGROUP/right' ] && exit 0
[ "$password" = 'none' ] && { echo 'gio: smb://nas/: No such share' >&2; exit 2; }
printf 'Password: '; read again
sleep 5
`,
    );
    await chmod(command, 0o755);
    const mount = (password: string) =>
      runGio(['mount', 'smb://nas/x'], { user: 'bo', password }, { command });
    await mount('right');
    await expect(mount('none')).rejects.toThrow('smb://nas/: No such share');
    await expect(mount('wrong')).rejects.toThrow('does not take');
    await expect(runGio(['mount'], undefined, { command })).rejects.toThrow('wants a name');
    await expect(runGio([], undefined, { command: join(home, 'no') })).rejects.toThrow('no `gio`');
  });

  it('asks the person about a server that nobody knows', async () => {
    const command = await put(
      'strange',
      `#!/bin/sh
printf 'Identity Verification Failed\nThe key of nas is ab:cd.\n[1] Cancel Login\n[2] Log In Anyway\nChoice: '
read choice
[ "$choice" = 2 ] && exit 0
exit 2
`,
    );
    await chmod(command, 0o755);
    const failure = await runGio(['mount'], undefined, { command }).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(StrangeServerError);
    expect(String(failure)).toContain('ab:cd');
    await runGio(['mount'], undefined, { command, trusted: true });
  });
});

describe('disks', () => {
  let bus: FakeBus;
  let client: DBusConnection;
  let mounted: boolean;
  const face = 'org.freedesktop.UDisks2';
  const bytes = (path: string) => [...Buffer.from(`${path}\0`)];
  const block = (drive: string, label: string, points: readonly string[], system = false) =>
    new Map([
      [
        `${face}.Block`,
        new Map<string, Variant>([
          ['Drive', new Variant('o', drive)],
          ['IdLabel', new Variant('s', label)],
          ['HintSystem', new Variant('b', system)],
          ['HintIgnore', new Variant('b', false)],
          ['Size', new Variant('t', 32_000_000_000n)],
        ]),
      ],
      [`${face}.Filesystem`, new Map([['MountPoints', new Variant('aay', points.map(bytes))]])],
    ]);
  const drive = (values: Readonly<Record<string, boolean>>) =>
    new Map([
      [
        `${face}.Drive`,
        new Map(Object.entries(values).map(([key, value]) => [key, new Variant('b', value)])),
      ],
    ]);

  beforeEach(async () => {
    bus = await fakeBus();
    mounted = false;
    bus.daemon = ({ member = '', path }) => {
      if (member === 'GetNameOwner') return { signature: 's', body: [':1.9'] };
      if (member === 'GetManagedObjects') {
        const objects = new Map([
          ['/d/ssd', drive({ Removable: false })],
          ['/d/usb', drive({ Removable: true, CanPowerOff: true })],
          ['/b/root', block('/d/ssd', 'root', ['/'], true)],
          ['/b/efi', block('/d/ssd', 'EFI', [], true)],
          ['/b/usb', block('/d/usb', 'STICK', mounted ? ['/run/media/ann/STICK'] : [])],
        ]);
        return { signature: 'a{oa{sa{sv}}}', body: [objects] };
      }
      if (member === 'Mount' && path === '/b/usb') {
        mounted = true;
        return { signature: 's', body: ['/run/media/ann/STICK'] };
      }
      if (member === 'Unmount') mounted = false;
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

  it('shows a stick, opens it, and lets it be taken out', async () => {
    const { port, stop } = await openVolumes({
      disks: new Service(client, face),
      shares: join(home, 'gvfs'),
      report,
      mounts: async () => [],
    });
    const stick = { id: '/b/usb', name: 'STICK', kind: 'removable', size: 32_000_000_000 };
    expect(port.state()).toEqual([{ ...stick, ejectable: true }]);
    expect(await port.mount('/b/usb')).toBe('/run/media/ann/STICK');
    expect(port.state()[0]?.path).toBe('/run/media/ann/STICK');
    bus.received.length = 0;
    await port.eject('/b/usb');
    const calls = bus.received.map(({ member, path }) => `${member} ${path}`);
    expect(calls.slice(0, 2)).toEqual(['Unmount /b/usb', 'PowerOff /d/usb']);
    expect(port.state()[0]?.path).toBeUndefined();
    stop();
  });

  it('unlocks a disk with its password, and locks it again', async () => {
    let [unlocked, open] = [false, false];
    const daemon = bus.daemon;
    const faces = (more: string, values: Record<string, Variant>) => [
      `${face}.${more}`,
      new Map(Object.entries(values)),
    ];
    bus.daemon = (message) => {
      const { member = '', path, body } = message;
      if (member === 'GetManagedObjects') {
        const outer = new Map(block('/d/usb', 'Backup', []));
        outer.delete(`${face}.Filesystem`);
        const clear = unlocked ? '/b/clear' : '/';
        const [name, values] = faces('Encrypted', { CleartextDevice: new Variant('o', clear) });
        const inner = new Map(block('/', 'Backup', open ? ['/run/media/ann/Backup'] : []));
        const about = inner.get(`${face}.Block`);
        about?.set('CryptoBackingDevice', new Variant('o', '/b/luks'));
        const objects = new Map<string, unknown>([
          ['/d/usb', drive({ Removable: true, CanPowerOff: true })],
          ['/b/luks', new Map([...outer, [name, values] as const])],
          ...(unlocked ? [['/b/clear', inner] as const] : []),
        ]);
        return { signature: 'a{oa{sa{sv}}}', body: [objects] };
      }
      if (member === 'Unlock') {
        if (body?.[0] !== 'tea') return { error: `${face}.Error.Failed` };
        unlocked = true;
        return { signature: 'o', body: ['/b/clear'] };
      }
      if (member === 'Mount' && path === '/b/clear') {
        open = true;
        return { signature: 's', body: ['/run/media/ann/Backup'] };
      }
      if (member === 'Unmount') open = false;
      if (member === 'Lock') unlocked = false;
      return daemon?.(message);
    };
    const { port, stop } = await openVolumes({
      disks: new Service(client, face),
      shares: join(home, 'gvfs'),
      report,
      mounts: async () => [],
    });
    expect(port.state()).toMatchObject([{ id: '/b/luks', name: 'Backup', locked: true }]);
    await expect(port.mount('/b/luks')).rejects.toThrow('only with a password');
    await expect(port.mount('/b/luks', 'wrong')).rejects.toThrow('not the password');
    expect(await port.mount('/b/luks', 'tea')).toBe('/run/media/ann/Backup');
    expect(port.state()).toMatchObject([{ id: '/b/clear', path: '/run/media/ann/Backup' }]);
    expect(port.state()[0]?.locked).toBeUndefined();
    bus.received.length = 0;
    await port.eject('/b/clear');
    const calls = bus.received.map(({ member, path }) => `${member} ${path}`);
    expect(calls.slice(0, 3)).toEqual(['Unmount /b/clear', 'Lock /b/luks', 'PowerOff /d/usb']);
    expect(port.state()).toMatchObject([{ id: '/b/luks', locked: true }]);
    stop();
  });

  it('shows what the kernel has open, without the service as well', async () => {
    const { port, stop } = await openVolumes({
      shares: join(home, 'gvfs'),
      report,
      mounts: async () => [
        { path: '/mnt/data', type: 'ext4', source: '/dev/sdb1', readOnly: false },
        { path: '/srv/films', type: 'cifs', source: '//nas/films', readOnly: false },
        { path: '/boot', type: 'vfat', source: '/dev/sda1', readOnly: false },
      ],
    });
    expect(port.state().map(({ name, kind, ejectable }) => [name, kind, ejectable])).toEqual([
      ['data', 'disk', false],
      ['films', 'network', false],
    ]);
    await expect(port.mount('/b/usb')).rejects.toThrow('no service');
    await expect(port.eject('/mnt/data')).rejects.toThrow('cannot be ejected');
    stop();
  });

  it('finds the folder of a server that it connected, and leaves it', async () => {
    const shares = join(home, 'gvfs');
    const gio = vi.fn(async ([, option]: readonly string[]) => {
      const folder = join(shares, 'smb-share:server=nas,share=films');
      if (option === '-u') await rm(folder, { recursive: true });
      else await mkdir(folder, { recursive: true });
    });
    const { port, stop } = await openVolumes({ shares, report, mounts: async () => [], gio });
    const path = await port.connect('smb://nas/films');
    expect(gio).toHaveBeenLastCalledWith(['mount', '-a', 'smb://nas/films'], undefined);
    expect(port.state()).toMatchObject([{ name: 'films', kind: 'network', path }]);
    expect(await port.connect('smb://NAS/Films')).toBe(path);
    await port.eject(path);
    expect(port.state()).toEqual([]);
    stop();
  });
});
