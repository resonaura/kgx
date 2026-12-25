/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ConformanceCheck } from '@kgx/app/testing';
import type { FsService } from '../port/fs.js';
import { checkWith, fail, inFolder, refuses, same, type YuzuConformanceOptions } from './check.js';

const names = async (fs: FsService, path: string): Promise<readonly string[]> =>
  (await fs.list(path)).map(({ name }) => name);

export function fileChecks(options: YuzuConformanceOptions): readonly ConformanceCheck[] {
  const check = checkWith(options);
  return [
    check('has the places of the person', async ({ fs }) => {
      const { home, ...others } = fs.places;
      if ((await fs.stat(home))?.kind !== 'folder') fail('there is no home folder');
      for (const place of Object.values(others))
        if (!place.startsWith(`${home}/`)) fail(`${place} is not in the home folder`);
    }),
    check('reads back what it wrote, as text and as bytes', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        const written = await fs.write(`${folder}/Юдзу 柚子.txt`, 'чай ✓');
        same('the size', written.size, new TextEncoder().encode('чай ✓').length);
        same('the text', await fs.readText(`${folder}/Юдзу 柚子.txt`), 'чай ✓');
        const bytes = new Uint8Array([0, 255, 1, 128]);
        await fs.write(`${folder}/bytes`, bytes);
        bytes.fill(7);
        same('the bytes', [...(await fs.read(`${folder}/bytes`))], [0, 255, 1, 128]);
        await fs.write(`${folder}/bytes`, '');
        same('an empty file', (await fs.read(`${folder}/bytes`)).length, 0);
        same('the folder', await names(fs, folder), ['bytes', 'Юдзу 柚子.txt']);
      });
    }),
    check('says what is wrong with a path', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.write(`${folder}/file`, 'x');
        same('nothing', await fs.stat(`${folder}/none`), null);
        await refuses('missing', () => fs.read(`${folder}/none`));
        await refuses('missing', () => fs.write(`${folder}/none/file`, 'x'));
        await refuses('not-a-file', () => fs.read(folder));
        await refuses('not-a-folder', () => fs.list(`${folder}/file`));
        await refuses('exists', () => fs.makeFolder(`${folder}/file`));
        await refuses('invalid', () => fs.stat('no/root'));
        await refuses('invalid', () => fs.write(`${folder}/${'x'.repeat(256)}`, ''));
      });
    }),
    check('makes folders on the way and none twice', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.makeFolder(`${folder}/a/b/c`);
        await fs.makeFolder(`${folder}/a/b`);
        same('the folder', await names(fs, `${folder}/a/b`), ['c']);
      });
    }),
    check('moves and copies whole folders, and never one into itself', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.makeFolder(`${folder}/a/b`);
        await fs.write(`${folder}/a/b/file`, 'one');
        await fs.copy(`${folder}/a`, `${folder}/copy`);
        await fs.write(`${folder}/copy/b/file`, 'two');
        same('the first', await fs.readText(`${folder}/a/b/file`), 'one');
        await fs.move(`${folder}/a`, `${folder}/copy/moved`);
        same('the moved', await fs.readText(`${folder}/copy/moved/b/file`), 'one');
        same('what is left', await names(fs, folder), ['copy']);
        await refuses('invalid', () => fs.move(`${folder}/copy`, `${folder}/copy/b/copy`));
        await refuses('invalid', () => fs.copy(`${folder}/copy`, `${folder}/copy/b/copy`));
      });
    }),
    check('asks before it takes a name that is there', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.write(`${folder}/one.txt`, 'one');
        await fs.write(`${folder}/two.txt`, 'two');
        await refuses('exists', () => fs.move(`${folder}/one.txt`, `${folder}/two.txt`));
        const beside = await fs.copy(`${folder}/one.txt`, `${folder}/two.txt`, 'keep-both');
        same('the other name', beside.name, 'two 2.txt');
        await fs.move(`${folder}/one.txt`, `${folder}/two.txt`, 'replace');
        same('the replaced', await fs.readText(`${folder}/two.txt`), 'one');
        same('the folder', await names(fs, folder), ['two 2.txt', 'two.txt']);
      });
    }),
    check('brings back from the trash to where it was', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.makeFolder(`${folder}/in`);
        await fs.write(`${folder}/in/file.txt`, 'old');
        const { id, origin } = await fs.trash(`${folder}/in/file.txt`);
        same('the first place', origin, `${folder}/in/file.txt`);
        same('the place', await fs.stat(origin), null);
        if (!(await fs.trashed()).some((item) => item.id === id)) fail('it is not in the trash');
        await fs.write(origin, 'new');
        same('the name', (await fs.restore(id)).name, 'file 2.txt');
        const again = await fs.trash(`${folder}/in/file 2.txt`);
        await fs.remove(`${folder}/in`);
        same('the path', (await fs.restore(again.id)).path, `${folder}/in/file 2.txt`);
        same('the text', await fs.readText(`${folder}/in/file 2.txt`), 'old');
        await refuses('missing', () => fs.restore(again.id));
      });
    }),
    check('takes back the last changes, one after another', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.write(`${folder}/a`, 'one');
        await fs.write(`${folder}/a`, 'two');
        await fs.move(`${folder}/a`, `${folder}/b`);
        await fs.trash(`${folder}/b`);
        if ((await fs.undo()) === null) fail('there is nothing to take back');
        same('after the trash', await names(fs, folder), ['b']);
        await fs.undo();
        same('after the move', await names(fs, folder), ['a']);
        await fs.undo();
        same('after the writing', await fs.readText(`${folder}/a`), 'one');
      });
    }),
    check('keeps tags', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.write(`${folder}/a`, '');
        await fs.setTags(`${folder}/a`, ['Red', 'Work', 'Red']);
        same('the tags', (await fs.move(`${folder}/a`, `${folder}/b`)).tags, ['Red', 'Work']);
        same(
          'what has the tag',
          (await fs.tagged('Work'))
            .map(({ path }) => path)
            .filter((path) => path.startsWith(folder)),
          [`${folder}/b`],
        );
        await fs.trash(`${folder}/b`);
        const there = (await fs.tagged('Work')).some(({ path }) => path.startsWith(folder));
        same('whether what is in the trash has it', there, false);
        await fs.undo();
        same('no tags', (await fs.setTags(`${folder}/b`, [])).tags, []);
      });
    }),
    check('tells who watches a folder, and no one else', async (host) => {
      await inFolder(host, async (folder) => {
        const { fs } = host;
        await fs.makeFolder(`${folder}/a`);
        await fs.makeFolder(`${folder}/b`);
        const heard = { a: 0, b: 0 };
        const stop = [
          fs.watch(`${folder}/a`, () => (heard.a += 1)),
          fs.watch(`${folder}/b`, () => (heard.b += 1)),
        ];
        await fs.write(`${folder}/a/file`, 'x');
        for (let wait = 0; heard.a === 0 && wait < 40; wait += 1)
          await new Promise((resolve) => setTimeout(resolve, 25));
        for (const end of stop) end();
        if (heard.a === 0) fail('the change was not told');
        same('what the other heard', heard.b, 0);
      });
    }),
  ];
}
