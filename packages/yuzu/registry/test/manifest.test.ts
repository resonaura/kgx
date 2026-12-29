/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { infoOf, ManifestError, parseManifest, parseToml } from '../src/index.js';
import { findBundles, readBundle } from '../src/node.js';

const GOOD = `
id = "org.example.tea"
name = "Tea"
version = "1.2.0"
`;

describe('the text of a manifest', () => {
  it('is read with its texts, numbers, lists and tables', () => {
    const text = `\uFEFF# Tea
name = "Yuzu \\"tea\\" \\u67DA" # after a value
path = 'C:\\plain'
"with space" = -1.5\r
list = [
  "a", # one
  ["b", 2],
]
[window]
wide = true
[[opens]]
kind = "a#b"
[[opens]]
kind = "b"
`;
    expect(parseToml(text)).toEqual({
      name: 'Yuzu "tea" 柚',
      path: 'C:\\plain',
      'with space': -1.5,
      list: ['a', ['b', 2]],
      window: { wide: true },
      opens: [{ kind: 'a#b' }, { kind: 'b' }],
    });
  });

  it.each([
    ['a = 1\na = 2', 2],
    ['[a]\n[a]', 2],
    ['a = 1 b = 2', 1],
    ['a = "one\ntwo"', 1],
    ['a = [1, 2', 1],
    ['a = 1979-05-27', 1],
    ['a = 010', 1],
    ['a = "\\q"', 1],
    ['a = "\\uD800"', 1],
    ['a.b = 1', 1],
    ['\n\na', 3],
    [`a = ${'['.repeat(100_000)}`, 1],
  ])('is refused where it makes no sense: %j', (text, line) => {
    expect(() => parseToml(text)).toThrow(`line ${line}:`);
  });

  it('changes no prototype', () => {
    const read = parseToml('__proto__ = 1\n[b]\n__proto__ = ["x"]\nconstructor = 2');
    expect(Object.keys(read)).toEqual(['__proto__', 'b']);
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
  });
});

describe('a manifest', () => {
  it('needs little, and says all that a program is', () => {
    const manifest = parseManifest(GOOD);
    expect(manifest).toMatchObject({
      main: 'app/main.js',
      permissions: [],
      single: false,
      many: false,
      stays: false,
      window: { width: 800, height: 600 },
    });
    expect(infoOf(manifest, true)).toEqual({
      id: 'org.example.tea',
      name: 'Tea',
      version: '1.2.0',
      categories: [],
      opens: [],
      system: true,
    });
  });

  it.each([
    ['id', 'id = "tea"'],
    ['id', 'id = "org.example/../tea"'],
    ['id', 'id = 5'],
    ['name', 'name = "a\\nb"'],
    ['version', 'version = "1"'],
    ['main', 'main = "../../bin/sh"'],
    ['main', 'main = "/bin/sh"'],
    ['icon', 'icon = "a\\\\b"'],
    ['opens', 'opens = ["text"]'],
    ['opens', 'opens = ["x-scheme-handler/*"]'],
    ['search', 'search = ["Two words"]'],
    ['permissions', 'permissions = ["everything"]'],
    ['single', 'single = "yes"'],
    ['many', 'many = 1'],
    ['stays', 'stays = true'],
    ['host', 'host = 99'],
    ['window.width', '[window]\nwidth = 0'],
    ['window.height', '[window]\nheight = 100\nminHeight = 200'],
  ])('is refused with the name of what is wrong: %s in %s', (key, line) => {
    const name = /^\w+/.exec(line)?.[0] ?? '';
    const rest = GOOD.split('\n').filter((other) => !other.startsWith(`${name} =`));
    const read = () => parseManifest([...rest, line].join('\n'));
    expect(read).toThrow(ManifestError);
    expect(read).toThrow(`"${key}"`);
  });
});

describe('a bundle', () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'bundles-'));
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  const make = async (name: string, manifest = GOOD): Promise<string> => {
    const resources = join(folder, `${name}.app/Contents/Resources`);
    await mkdir(join(resources, 'app'), { recursive: true });
    await writeFile(join(resources, 'Yuzu.toml'), manifest);
    await writeFile(join(resources, 'app/main.js'), '');
    return join(folder, `${name}.app`);
  };

  it('is found beside others, also beside broken ones', async () => {
    await make('Tea');
    await make('Broken', 'id = ');
    await mkdir(join(folder, 'Empty.app'));
    await mkdir(join(folder, 'Folder'));
    const { bundles, broken } = await findBundles(folder);
    expect(bundles.map(({ manifest }) => manifest.name)).toEqual(['Tea']);
    expect(broken.map(({ path }) => path)).toEqual([
      join(folder, 'Broken.app'),
      join(folder, 'Empty.app'),
    ]);
    expect(broken[0]?.reason).toContain('line 1');
    expect(await findBundles(join(folder, 'none'))).toEqual({ bundles: [], broken: [] });
  });

  it('has no files but its own', async () => {
    const path = await make('Tea');
    const main = join(path, 'Contents/Resources/app/main.js');
    await rm(main);
    await expect(readBundle(path)).rejects.toThrow('has no');
    await writeFile(join(folder, 'other.js'), '');
    await symlink(join(folder, 'other.js'), main);
    await expect(readBundle(path)).rejects.toThrow('leads out');
  });
});
