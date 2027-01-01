/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { insidePath, pack, unpack } from '../../src/services/nearby/cpio.js';
import { Feed } from '../../src/services/nearby/feed.js';
import { readPlist, writePlist } from '../../src/services/nearby/plist.js';

async function* pieces(bytes: Buffer, size: number): AsyncGenerator<Buffer> {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size);
}

it('writes a property list and reads the same', () => {
  const value = {
    SenderComputerName: 'Ноутбук 葵',
    ConvertMediaFormats: false,
    Files: Array.from({ length: 300 }, (_, index) => ({
      FileName: `${index}.png`,
      Size: index * 1e7,
    })),
    Icon: Uint8Array.from([1, 2, 255]),
    Below: -5,
  };
  expect(readPlist(writePlist(value))).toEqual(value);
});

it('refuses a property list that lies about itself', () => {
  const good = writePlist({ a: ['b', 'c'] });
  expect(() => readPlist(Buffer.from('<plist/>'.padEnd(60)))).toThrow('no binary');
  for (let at = 8; at < good.length; at += 1) {
    const bad = Buffer.from(good);
    bad[at] = 0xff;
    // Either it is still a list, or an error says why not. It never hangs and never reads past the end.
    try {
      readPlist(bad);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
    }
  }
  // A list that has itself in it.
  expect(() =>
    readPlist(
      Buffer.concat([
        Buffer.from('bplist00'),
        Buffer.from([0xa1, 0, 8]),
        good.subarray(-32, -24),
        Buffer.from([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10]),
      ]),
    ),
  ).toThrow('too deep');
});

it.runIf(process.platform === 'darwin')('writes lists that the system itself reads', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'kgx-')), 'a.plist');
  writeFileSync(file, writePlist({ Name: 'Ж', Files: [{ Size: 70000 }], On: true }));
  const xml = execFileSync('plutil', ['-convert', 'xml1', '-o', '-', file], { encoding: 'utf8' });
  expect(xml).toContain('<string>Ж</string>');
  expect(xml).toContain('<integer>70000</integer>');
  execFileSync('plutil', ['-convert', 'binary1', file]);
  expect(readPlist(readFileSync(file))).toEqual({ Name: 'Ж', Files: [{ Size: 70000 }], On: true });
});

const entry = (name: string, text: string) => ({
  name,
  folder: false,
  size: Buffer.byteLength(text),
  read: () => pieces(Buffer.from(text), 3),
});

async function gather(archive: Buffer, size: number): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  await unpack(new Feed(pieces(archive, size)), async (path, { folder }, bytes) => {
    const parts: Buffer[] = [];
    for await (const piece of bytes) parts.push(piece);
    found[path.join('/')] = folder ? '(folder)' : Buffer.concat(parts).toString();
  });
  return found;
}

it('packs files and takes them apart, however the bytes are cut', async () => {
  const parts: Buffer[] = [];
  const folder = { name: 'trip', folder: true, size: 0, read: () => pieces(Buffer.alloc(0), 1) };
  for await (const part of pack([folder, entry('trip/день.txt', 'сонце'), entry('b.txt', '')]))
    parts.push(part);
  const archive = Buffer.concat(parts);
  for (const size of [1, 7, 4096])
    expect(await gather(archive, size)).toEqual({
      trip: '(folder)',
      'trip/день.txt': 'сонце',
      'b.txt': '',
    });
  const [dir, file] = [mkdtempSync(join(tmpdir(), 'kgx-')), 'a.cpio'];
  writeFileSync(join(dir, file), archive);
  execFileSync('sh', ['-c', `cpio -id < ${file}`], { cwd: dir, stdio: 'ignore' });
  expect(readFileSync(join(dir, 'trip/день.txt'), 'utf8')).toBe('сонце');
  writeFileSync(join(dir, 'c.txt'), 'hello');
  const newer = execFileSync('sh', ['-c', 'echo c.txt | cpio -o -H newc'], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  expect(await gather(newer, 5)).toEqual({ 'c.txt': 'hello' });
});

it('lets nothing out of the folder that takes it', () => {
  expect(insidePath('./a/b')).toEqual(['a', 'b']);
  expect(insidePath('/etc/passwd')).toEqual(['etc', 'passwd']);
  expect(insidePath('../x')).toBeNull();
  expect(insidePath('a/../../x')).toBeNull();
  expect(insidePath('.')).toBeNull();
});
