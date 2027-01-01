/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openIndex, type FileIndex } from '../src/node.js';

let folder: string;
let home: string;
let index: FileIndex;
const put = (path: string, text: string | Uint8Array): void => {
  const at = join(home, path);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text);
};
const start = (without: readonly string[] = []): FileIndex =>
  openIndex({ file: join(folder, 'index.db'), roots: [home], without });
const names = (...queries: readonly string[]): readonly string[] =>
  index.search(queries, 10).map(({ path }) => path.slice(home.length + 1));

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-index-'));
  home = join(folder, 'home');
  put('Documents/Letter.txt', 'Dear Hana,\n\nthe tree has its first fruit.\n');
  put('Documents/Мой сад.md', 'Полить юдзу и подвязать розы.');
  put('Pictures/Fruit bowl.png', new Uint8Array([137, 80, 78, 71, 0]));
  put('Broken.txt', new Uint8Array([102, 114, 117, 105, 116, 0]));
  put('.secret/fruit.txt', 'fruit');
  put('work/node_modules/fruit.txt', 'fruit');
  index = start();
  await index.refresh();
});
afterEach(() => {
  index.close();
  rmSync(folder, { recursive: true, force: true });
});

it('finds names first, then the words of texts, and nothing that is hidden', () => {
  expect(names('fruit')).toEqual(['Pictures/Fruit bowl.png', 'Documents/Letter.txt']);
  expect(index.search(['fruit'], 10)[1]?.excerpt).toContain('its first fruit');
  expect(names('owl')).toEqual(['Pictures/Fruit bowl.png']);
  expect(names('docum')).toEqual(['Documents']);
});

it('reads other alphabets, and each reading of what was typed', () => {
  expect(names('мой')).toEqual(['Documents/Мой сад.md']);
  expect(names('юдз')).toEqual(['Documents/Мой сад.md']);
  expect(names('kbcn', 'letter')).toEqual(['Documents/Letter.txt']);
});

it('takes signs of a query as letters', () => {
  for (const query of ['"', '100%', '_', 'a" OR "b', 'name:fruit*', 'NEAR(', '\\'])
    expect(() => names(query)).not.toThrow();
  expect(names('%%')).toEqual([]);
});

it('sees what changed, moved and went, and nothing where nothing did', async () => {
  expect(await index.refresh()).toMatchObject({ changed: 0 });
  put('Documents/Letter.txt', 'Dear Hana,\n\nthe snow has come.\n');
  utimesSync(join(home, 'Documents/Letter.txt'), 5, 5);
  renameSync(join(home, 'Pictures'), join(home, 'Photos'));
  rmSync(join(home, 'Broken.txt'));
  await index.refresh();
  expect(names('snow')).toEqual(['Documents/Letter.txt']);
  expect(names('fruit')).toEqual(['Photos/Fruit bowl.png']);
  expect(names('broken')).toEqual([]);
});

it('keeps what it knows, and forgets a folder that is left out from now on', async () => {
  index.close();
  index = start([join(home, 'Documents'), 'work']);
  expect(names('letter')).toEqual(['Documents/Letter.txt']);
  await index.refresh();
  expect(names('letter')).toEqual([]);
  expect(names('docum')).toEqual([]);
  expect(names('bowl')).toEqual(['Pictures/Fruit bowl.png']);
});

it('drops existing contents only for a valid cache tag and notices its removal', async () => {
  put('project/target/build/existing.txt', 'builditem');
  put('project/target/CACHEDIR.TAG', 'not a signature');
  put('target/manual.txt', 'handwritten');
  await index.refresh();
  expect(names('builditem')).toEqual(['project/target/build/existing.txt']);
  put('project/target/CACHEDIR.TAG', 'Signature: 8a477f597d28d172789f06886806bc55\n# Cache');
  await index.refresh();
  expect(names('builditem')).toEqual([]);
  expect(names('handwritten')).toEqual(['target/manual.txt']);
  expect(await index.refresh()).toMatchObject({ changed: 0 });
  rmSync(join(home, 'project/target/CACHEDIR.TAG'));
  await index.refresh();
  expect(names('builditem')).toEqual(['project/target/build/existing.txt']);
});
