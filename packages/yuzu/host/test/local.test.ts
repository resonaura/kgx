/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { constants } from 'node:fs';
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalFiles, parseMounts } from '../src/node.js';
import { fileChecks } from '../src/testing/files.js';
import { system } from './system.js';

/** A path that lies on another disk, as far as `rename` says. */
const other = vi.hoisted(() => ({ disk: '' }));
/** No file is copied at once by the disk itself. */
const slow = vi.hoisted(() => ({ disk: false }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  return {
    ...real,
    copyFile: async (from: string, to: string, mode = 0) => {
      if (slow.disk && (mode & constants.COPYFILE_FICLONE_FORCE) !== 0)
        throw Object.assign(new Error('no clones'), { code: 'ENOTSUP' });
      return real.copyFile(from, to, mode);
    },
    rename: async (from: string, to: string) => {
      const far = (path: string): boolean => other.disk !== '' && path.startsWith(other.disk);
      if (far(from) !== far(to)) throw Object.assign(new Error('far'), { code: 'EXDEV' });
      return real.rename(from, to);
    },
  };
});

let root: string;
let home: string;
let files: LocalFiles;
const report = vi.fn();
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'yz-files-')));
  home = join(root, 'home');
  for (const name of ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'])
    await mkdir(join(home, name), { recursive: true });
  files = new LocalFiles({ home, mounts: async () => [], report });
});
afterEach(async () => {
  other.disk = '';
  slow.disk = false;
  await files.dispose();
  await rm(root, { recursive: true, force: true });
  report.mockClear();
});

describe('the files of a computer', () => {
  const create = () => ({ ...system().host('files'), fs: files });
  for (const { name, run } of fileChecks({ create })) it(name, run);

  it('tells how far a copy is, and leaves all as it was when it is stopped', async () => {
    other.disk = join(root, 'disk');
    await mkdir(join(home, 'film'));
    await mkdir(other.disk);
    await writeFile(join(home, 'film/a.mov'), new Uint8Array(9 * 1024 * 1024));
    await writeFile(join(home, 'film/b.txt'), 'words');
    await writeFile(join(other.disk, 'film'), 'old');
    const told: (readonly [number, number])[] = [];
    const total = 9 * 1024 * 1024 + 5;
    await files.copy(join(home, 'film'), join(home, 'again'), 'fail', {
      onProgress: (...now) => void told.push(now),
    });
    expect(told.at(-1)).toEqual([total, total]);
    const stopper = new AbortController();
    await expect(
      files.move(join(home, 'film'), join(other.disk, 'film'), 'replace', {
        stop: stopper.signal,
        onProgress: () => stopper.abort(),
      }),
    ).rejects.toMatchObject({ code: 'stopped' });
    expect(await readdir(other.disk)).toEqual(['film']);
    expect(await readFile(join(other.disk, 'film'), 'utf8')).toBe('old');
    expect((await readdir(join(home, 'film'))).toSorted()).toEqual(['a.mov', 'b.txt']);
    expect(await files.trashed()).toEqual([]);
  });

  it('copies in parts where a disk cannot do it at once', async () => {
    slow.disk = true;
    const bytes = new Uint8Array(9 * 1024 * 1024).map((_, at) => at % 251);
    await writeFile(join(home, 'a.bin'), bytes, { mode: 0o640 });
    const told: number[] = [];
    await files.copy(join(home, 'a.bin'), join(home, 'b.bin'), 'fail', {
      onProgress: (done) => void told.push(done),
    });
    expect(told).toHaveLength(3);
    expect(Buffer.compare(await readFile(join(home, 'b.bin')), bytes)).toBe(0);
    const [from, to] = [await stat(join(home, 'a.bin')), await stat(join(home, 'b.bin'))];
    expect(to.mode).toBe(from.mode);
    expect(Math.abs(to.mtimeMs - from.mtimeMs)).toBeLessThan(10);
    const stopper = new AbortController();
    const copied = files.copy(join(home, 'a.bin'), join(home, 'c.bin'), 'fail', {
      stop: stopper.signal,
      onProgress: () => stopper.abort(),
    });
    await expect(copied).rejects.toMatchObject({ code: 'stopped' });
    expect(
      (await readdir(home)).filter((name) => name.includes('part') || name === 'c.bin'),
    ).toEqual([]);
  });

  it('says who may use a file, and lets its owner change that', async () => {
    const file = join(home, 'run.sh');
    await writeFile(file, 'true');
    await chmod(file, 0o4640);
    const before = await files.access(file);
    expect(before).toMatchObject({ owner: 'write', group: 'read', others: 'none', runs: false });
    expect(before).toMatchObject({ mayChange: true, user: userInfo().username });
    await files.setAccess(file, { ...before, others: 'read', runs: true }, false);
    expect((await stat(file)).mode & 0o7777).toBe(0o4755);
    await files.setAccess(file, { ...before, owner: 'read', group: 'none' }, false);
    expect((await stat(file)).mode & 0o777).toBe(0o400);
    await expect(files.access(join(home, 'none'))).rejects.toMatchObject({ code: 'missing' });
  });

  it('gives rights to all that is in a folder, but not through links', async () => {
    const folder = join(home, 'shared');
    await mkdir(join(folder, 'in'), { recursive: true });
    await writeFile(join(folder, 'in/a.txt'), '', { mode: 0o600 });
    await writeFile(join(folder, 'in/run'), '', { mode: 0o700 });
    await writeFile(join(home, 'away.txt'), '', { mode: 0o600 });
    await symlink(join(home, 'away.txt'), join(folder, 'link'));
    const rights = { owner: 'write', group: 'read', others: 'none', runs: false } as const;
    await files.setAccess(folder, rights, true);
    const modeOf = async (path: string) => (await stat(join(home, path))).mode & 0o777;
    expect(await modeOf('shared')).toBe(0o750);
    expect(await modeOf('shared/in')).toBe(0o750);
    expect(await modeOf('shared/in/a.txt')).toBe(0o640);
    expect(await modeOf('shared/in/run')).toBe(0o750);
    expect(await modeOf('away.txt')).toBe(0o600);
  });

  it('keeps the way into the places of the person', async () => {
    const rights = { owner: 'none', group: 'none', others: 'none', runs: false } as const;
    await expect(files.setAccess(home, rights, false)).rejects.toMatchObject({ code: 'protected' });
    expect(await files.list(home)).not.toEqual([]);
  });

  it('tells of a change in a file that has the name of its folder', async () => {
    const folder = join(home, 'Desktop');
    await writeFile(join(folder, 'Desktop'), 'before');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const heard = vi.fn();
    const stop = files.watch(folder, heard);
    await new Promise((resolve) => setTimeout(resolve, 200));
    heard.mockClear();
    await writeFile(join(folder, 'Desktop'), 'after');
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());
    stop();
  });

  it('leaves nothing half made in a folder', async () => {
    await files.write(join(home, 'a.txt'), 'one');
    await files.write(join(home, 'a.txt'), 'two');
    await files.copy(join(home, 'a.txt'), join(home, 'b.txt'));
    await expect(files.write(join(home, 'none/b'), 'x')).rejects.toMatchObject({ code: 'missing' });
    expect((await readdir(home)).filter((name) => name.includes('.part'))).toEqual([]);
  });

  it('writes through a link, and keeps the rights of the file', async () => {
    await writeFile(join(home, 'script'), 'one', { mode: 0o750 });
    await chmod(join(home, 'script'), 0o750);
    await symlink('script', join(home, 'link'));
    await files.write(join(home, 'link'), 'two');
    expect(await readlink(join(home, 'link'))).toBe('script');
    expect(await readFile(join(home, 'script'), 'utf8')).toBe('two');
    expect((await stat(join(home, 'script'))).mode & 0o777).toBe(0o750);
  });

  it('copies links as links, and shows one that leads nowhere', async () => {
    await mkdir(join(home, 'in'));
    await symlink('nowhere', join(home, 'in/link'));
    await files.copy(join(home, 'in'), join(home, 'out'));
    expect((await lstat(join(home, 'out/link'))).isSymbolicLink()).toBe(true);
    expect(await files.list(join(home, 'out'))).toMatchObject([{ name: 'link', kind: 'file' }]);
  });

  it('writes notes in the trash that other systems read', async () => {
    await files.write(join(home, 'Юдзу 50%.txt'), 'x');
    const { id, deleted } = await files.trash(join(home, 'Юдзу 50%.txt'));
    const trash = join(home, '.local/share/Trash');
    expect(id).toBe(join(trash, 'files/Юдзу 50%.txt'));
    const note = await readFile(join(trash, 'info/Юдзу 50%.txt.trashinfo'), 'utf8');
    const path = `${home}/Юдзу 50%.txt`.split('/').map(encodeURIComponent).join('/');
    expect(note).toMatch(/^\[Trash Info\]\n/);
    expect(note).toContain(`\nPath=${path}\n`);
    expect(note).toMatch(/\nDeletionDate=\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\n$/);
    expect(Math.abs(deleted - Date.now())).toBeLessThan(5000);
    await files.write(join(home, 'Юдзу 50%.txt'), 'y');
    await files.trash(join(home, 'Юдзу 50%.txt'));
    expect(await files.trashed()).toHaveLength(2);
    await files.emptyTrash();
    expect(await readdir(join(trash, 'info'))).toEqual([]);
    expect(await readdir(join(trash, 'files'))).toEqual([]);
  });

  it('puts what is replaced into the trash', async () => {
    await files.write(join(home, 'a'), 'new');
    await files.write(join(home, 'b'), 'old');
    await files.move(join(home, 'a'), join(home, 'b'), 'replace');
    const [thrown] = await files.trashed();
    expect(await readFile(thrown?.id ?? '', 'utf8')).toBe('old');
  });

  it('goes to another disk as a whole, with its tags, and back', async () => {
    other.disk = join(root, 'stick');
    await mkdir(other.disk);
    await files.makeFolder(join(home, 'trip/photos'));
    await files.write(join(home, 'trip/photos/one'), '1');
    await files.setTags(join(home, 'trip/photos/one'), ['Red']);
    await files.move(join(home, 'trip'), join(other.disk, 'trip'));
    expect(await files.stat(join(home, 'trip'))).toBeNull();
    expect((await files.stat(join(other.disk, 'trip/photos/one')))?.tags).toEqual(['Red']);
    await files.undo();
    expect((await files.stat(join(home, 'trip/photos/one')))?.tags).toEqual(['Red']);
    expect(await readdir(other.disk)).toEqual([]);
  });

  it('keeps the places of the person', async () => {
    for (const path of ['/', home, join(home, 'Desktop'), root]) {
      await expect(files.trash(path)).rejects.toMatchObject({ code: 'protected' });
      await expect(files.remove(path)).rejects.toMatchObject({ code: 'protected' });
    }
    expect((await files.stat(join(home, 'Desktop')))?.protected).toBe(true);
  });

  it.skipIf(process.getuid?.() === 0)('says what may not be changed', async () => {
    await mkdir(join(home, 'closed'));
    await writeFile(join(home, 'closed/a'), 'x');
    await chmod(join(home, 'closed'), 0o500);
    expect(await files.list(join(home, 'closed'))).toMatchObject([{ protected: true }]);
    await expect(files.write(join(home, 'closed/b'), 'x')).rejects.toMatchObject({
      code: 'protected',
    });
    await chmod(join(home, 'closed'), 0o700);
  });

  it('hears what other programs change in a folder', async () => {
    const heard = vi.fn();
    const stop = files.watch(join(home, 'Documents'), heard);
    // The system needs a moment before it tells of a new watcher's folder.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await writeFile(join(home, 'Documents/new'), 'x');
    await vi.waitFor(() => expect(heard).toHaveBeenCalled(), { timeout: 5000 });
    stop();
    expect(files.watch(join(home, 'none'), heard)).toBeTypeOf('function');
    expect(report).toHaveBeenCalledOnce();
  });

  it('reads the disks that are there', () => {
    const text = [
      '22 1 8:2 / / rw,relatime shared:1 - ext4 /dev/sda2 rw',
      '40 22 8:17 / /run/media/yu/My\\040Stick rw,nosuid shared:9 - vfat /dev/sdb1 rw',
      '41 22 0:50 / /mnt/home ro,relatime - cifs //server/home ro,vers=3.1',
    ].join('\n');
    expect(parseMounts(text)).toEqual([
      { path: '/', type: 'ext4', source: '/dev/sda2', readOnly: false },
      { path: '/run/media/yu/My Stick', type: 'vfat', source: '/dev/sdb1', readOnly: false },
      { path: '/mnt/home', type: 'cifs', source: '//server/home', readOnly: true },
    ]);
  });
});
