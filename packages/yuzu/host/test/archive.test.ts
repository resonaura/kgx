/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFileSync } from 'node:child_process';
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { staysIn, wayOf, whole } from '../src/archive/bytes.js';
import {
  isArchive,
  stemOf,
  unpack,
  writeZip,
  type Packed,
  type Sink,
} from '../src/archive/index.js';
import { readZip } from '../src/archive/zip.js';
import { pack, unpackInto } from '../src/local/archive.js';

const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const sourceOf = (bytes: Uint8Array) => ({
  size: bytes.length,
  read: (at: number, length: number) => Promise.resolve(bytes.subarray(at, at + length)),
});
const file = (path: string, value: string, more: Partial<Packed> = {}): Packed => ({
  path: path.split('/'),
  kind: 'file',
  modified: Date.UTC(2026, 11, 24, 10, 0, 1),
  size: text(value).length,
  bytes: () => [text(value)],
  ...more,
});
async function zipOf(...items: readonly Packed[]): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  await writeZip(items, (part) => void parts.push(part));
  return whole(parts);
}
const nowhere: Sink = {
  folder: async () => undefined,
  file: async (_, bytes) => void (await whole(bytes)),
  link: async () => undefined,
};

describe('names in an archive', () => {
  it('never lead out of it', () => {
    expect(wayOf('./a//b/')).toEqual(['a', 'b']);
    for (const name of ['/etc/passwd', '../x', 'a/../../x', 'a\0b'])
      expect(() => wayOf(name)).toThrow('outside');
    expect(staysIn(['a', 'b'], '../c')).toBe(true);
    for (const target of ['', '/etc', '../../c', 'c/../../d', 'link/..'])
      expect([target, staysIn(['a', 'b'], target)]).toEqual([target, false]);
    expect(isArchive('Photos.tar.gz')).toBe(true);
    expect(stemOf('Photos.tar.gz')).toBe('Photos');
  });
});

describe('a zip', () => {
  it('keeps names, times and rights', async () => {
    const zip = await zipOf(file('Дім/чай.sh', 'one '.repeat(100), { mode: 0o750 }));
    const [entry] = await readZip(sourceOf(zip));
    expect(entry).toMatchObject({
      path: ['Дім', 'чай.sh'],
      mode: 0o750,
      modified: Date.UTC(2026, 11, 24, 10, 0, 1),
    });
    expect(await whole(entry?.bytes() ?? [])).toEqual(text('one '.repeat(100)));
  });

  it('is refused when a byte is another one, when it is cut, and when more comes out', async () => {
    const zip = await zipOf(file('a.txt', 'tea and more tea, and more'));
    const other = zip.slice();
    other[45] = (other[45] ?? 0) ^ 255;
    await expect(unpack(sourceOf(other), nowhere)).rejects.toThrow('damaged');
    await expect(unpack(sourceOf(zip.slice(0, -30)), nowhere)).rejects.toThrow('zip');
    await expect(unpack(sourceOf(zip), nowhere, { most: 10 })).rejects.toThrow('too large');
    // The list says that there is less than comes out.
    const trap = zip.slice();
    const view = new DataView(trap.buffer);
    for (let at = 0; at < trap.length - 4; at += 1)
      if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, 3, true);
    await expect(unpack(sourceOf(trap), nowhere)).rejects.toThrow('damaged');
  });

  it('has room for files that are larger than four gigabytes', async () => {
    const size = 5 * 2 ** 30;
    let far = 0;
    const kept = new Map<number, Uint8Array>();
    // The bytes are not made: only what the format says of them is looked at.
    await writeZip(
      [file('small', 'x'), { ...file('large', ''), kind: 'link', size, bytes: () => [text('y')] }],
      (part) => {
        kept.set(far, part);
        far += part.length;
      },
    );
    const zip = await whole(kept.values());
    const entries = await readZip(sourceOf(zip));
    expect(entries.map(({ path }) => path[0])).toEqual(['small', 'large']);
    expect(entries[1]?.size).toBe(1);
  });
});

describe('archives on the disk', () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'yuzu-archive-'));
    await mkdir(join(folder, 'in/deep'), { recursive: true });
    await writeFile(join(folder, 'in/deep/run.sh'), 'echo tea\n');
    await chmod(join(folder, 'in/deep/run.sh'), 0o755);
    await writeFile(join(folder, 'in/чай.txt'), 'чай\n'.repeat(100_000));
    await symlink('deep/run.sh', join(folder, 'in/link'));
  });
  afterEach(() => rm(folder, { recursive: true }));
  const run = (command: string, ...args: string[]): string =>
    execFileSync(command, args, { cwd: folder, encoding: 'utf8' });
  const same = async (out: string): Promise<void> => {
    expect((await readdir(out)).toSorted()).toEqual(['deep', 'link', 'чай.txt']);
    expect(await readFile(join(out, 'чай.txt'), 'utf8')).toBe('чай\n'.repeat(100_000));
    expect((await stat(join(out, 'deep/run.sh'))).mode & 0o777).toBe(0o755);
    expect((await lstat(join(out, 'link'))).isSymbolicLink()).toBe(true);
    expect(await readFile(join(out, 'link'), 'utf8')).toBe('echo tea\n');
  };

  it('are read by the programs of the system', async () => {
    await pack([join(folder, 'in')], join(folder, 'out.zip'));
    expect(run('unzip', '-tq', 'out.zip')).toContain('No errors');
    run('unzip', '-q', 'out.zip', '-d', 'theirs');
    await same(join(folder, 'theirs/in'));
  });

  it('come from the programs of the system', async () => {
    run('zip', '-qry', 'theirs.zip', 'in');
    run('tar', '-cf', 'theirs.tar', 'in');
    run('tar', '-czf', 'theirs.tar.gz', 'in');
    for (const name of ['theirs.zip', 'theirs.tar', 'theirs.tar.gz']) {
      const out = join(folder, `${name}.out`);
      await mkdir(out);
      await unpackInto(join(folder, name), out);
      await same(join(out, 'in'));
    }
  });

  it('put nothing elsewhere through a link', async () => {
    const link = (path: string, target: string): Packed => file(path, target, { kind: 'link' });
    const cases = [
      [link('a', '/tmp')],
      [link('a', '..')],
      [link('b', '.'), link('a/l', 'b/../..')],
    ];
    for (const [index, items] of cases.entries()) {
      await writeFile(join(folder, 'bad.zip'), await zipOf(...items));
      const out = join(folder, `bad-${index}`);
      await mkdir(out);
      await expect(unpackInto(join(folder, 'bad.zip'), out)).rejects.toThrow('leads out');
    }
    // A name that is a link and a folder at once.
    await writeFile(join(folder, 'bad.zip'), await zipOf(link('a', 'in'), file('a/x', 'x')));
    await mkdir(join(folder, 'both'));
    await expect(unpackInto(join(folder, 'bad.zip'), join(folder, 'both'))).rejects.toThrow();
  });
});
