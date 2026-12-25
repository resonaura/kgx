/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pictureIn, readTexts } from '../src/local/plist.js';
import { openRegistry } from '../src/node.js';

const LIST = `<?xml version="1.0"?><!-- <key>CFBundleName</key> --><plist version="1.0"><dict>
  <key>Kinds</key><array><dict><key>CFBundleName</key><string>Inner</string></dict></array>
  <key>Empty</key><dict/>
  <key>Minimum</key><integer>4</integer><string>stray</string>
  <key>CFBundleName</key><string>Tea &amp; Leaves &#10003;</string>
  <key>CFBundleShortVersionString</key><string>2.1</string>
  <key>CFBundleIconFile</key><string>Icon</string>
</dict></plist>`;

/** The head of a PNG is all that is looked at. */
const picture = (width: number): Buffer => {
  const data = Buffer.alloc(40);
  data.set([0x89, 0x50, 0x4e, 0x47]);
  data.writeUInt32BE(width, 16);
  return data;
};
const icons = (...all: readonly Buffer[]): Buffer => {
  const parts = all.map((data) => {
    const head = Buffer.from('ic070000');
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  });
  return Buffer.concat([Buffer.from('icns0000'), ...parts]);
};

let home: string;
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'stranger-')));
});
afterEach(() => rm(home, { recursive: true, force: true }));

it('reads the texts at the top of a list and nothing below', () => {
  expect(Object.fromEntries(readTexts(Buffer.from(LIST)))).toEqual({
    CFBundleName: 'Tea & Leaves ✓',
    CFBundleShortVersionString: '2.1',
    CFBundleIconFile: 'Icon',
  });
});

it.runIf(spawnSync('plutil', ['-help']).error === undefined)(
  'reads the binary form as well, and fails for one that lies',
  () => {
    const { stdout } = spawnSync('plutil', ['-convert', 'binary1', '-o', '-', '-'], {
      input: LIST.replace('<string>stray</string>', ''),
    });
    expect(readTexts(stdout).get('CFBundleName')).toBe('Tea & Leaves ✓');
    expect(readTexts(stdout).get('CFBundleShortVersionString')).toBe('2.1');
    const bad = Buffer.from(stdout);
    bad.writeUInt32BE(0xffff, bad.length - 4);
    expect(() => readTexts(bad)).toThrow(RangeError);
    expect(() => readTexts(stdout.subarray(0, 20))).toThrow(RangeError);
  },
);

it('takes the largest picture that is not too large, also from a file that is cut off', () => {
  const file = icons(
    picture(128),
    Buffer.from('old form, not a picture'),
    picture(512),
    picture(1024),
  );
  expect(pictureIn(file)?.readUInt32BE(16)).toBe(512);
  expect(pictureIn(file.subarray(0, 100))?.readUInt32BE(16)).toBe(128);
  expect(pictureIn(Buffer.from('icns00000000'))).toBeUndefined();
  expect(pictureIn(picture(128))).toBeUndefined();
});

it('shows a program for another system apart from the others, and never starts it', async () => {
  const contents = join(home, 'Applications/Tea.app/Contents');
  await mkdir(join(contents, 'MacOS'), { recursive: true });
  await mkdir(join(contents, 'Resources'));
  await writeFile(join(contents, 'Info.plist'), LIST);
  await writeFile(join(contents, 'Resources/Icon.icns'), icons(picture(256)));
  await mkdir(join(home, 'Applications/Broken.app'));
  const thrown: string[] = [];
  const registry = await openRegistry({
    env: { HOME: home, XDG_DATA_DIRS: join(home, 'none') },
    system: join(home, 'system'),
    cache: join(home, 'cache'),
    trusted: join(home, 'trusted.json'),
    trash: async (path) => {
      thrown.push(path);
      await rename(path, join(home, 'gone'));
    },
    report: vi.fn(),
  });
  try {
    const { programs, strangers, broken } = registry.state();
    expect(programs).toEqual([]);
    expect(broken.map(({ path }) => path)).toEqual([join(home, 'Applications/Broken.app')]);
    const [tea] = strangers;
    expect(tea).toMatchObject({
      name: 'Tea & Leaves ✓',
      version: '2.1',
      elsewhere: true,
      removable: true,
    });
    expect((await readFile(tea?.icon ?? '')).readUInt32BE(16)).toBe(256);
    await expect(registry.at(tea?.path ?? '')).rejects.toThrow('another system');
    await vi.waitFor(() => expect(registry.state().strangers[0]?.size).toBeGreaterThan(0));
    await registry.remove(tea?.id ?? '');
    expect(thrown).toEqual([tea?.path]);
    expect(registry.state().strangers).toEqual([]);
  } finally {
    await registry.close();
  }
});
