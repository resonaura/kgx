/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createMemoryFileSystem } from '@kgx/ui';
import { describe, expect, it } from 'vitest';
import { say, isMessage } from '../../src/locale/messages.js';
import { withNames } from '../../src/programs/explorer/names.js';

const russian = (text: string): string => (isMessage(text) ? say(['ru'], text) : text);
const disk = withNames(
  createMemoryFileSystem({
    id: 'root',
    name: 'Computer',
    children: [
      {
        id: 'Applications',
        name: 'Applications',
        children: [
          { id: 'app/weather', name: 'Weather' },
          { id: 'app/other', name: 'Gimp' },
        ],
      },
      { id: 'Weather', name: 'Weather', size: 1 },
    ],
  }),
  russian,
);
const { signal } = new AbortController();
const names = async (folder: string, query = ''): Promise<string[]> =>
  (await disk.list(folder, { signal, query })).entries.map(({ name }) => name);

describe('programs in Files', () => {
  it('are called as in the Dock, and files keep their names', async () => {
    expect(await names('Applications')).toEqual(expect.arrayContaining(['Погода', 'Gimp']));
    expect(await names('root')).toContain('Weather');
    expect((await disk.list('Applications', { signal })).path.at(-1)?.name).toBe('Приложения');
  });

  it('are found by both of their names', async () => {
    expect(await names('Applications', 'пог')).toEqual(['Погода']);
    expect(await names('Applications', 'weath')).toEqual(['Погода']);
    expect(await names('Applications', 'nothing')).toEqual([]);
  });
});
