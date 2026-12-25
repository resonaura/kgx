/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { bundles, type Found } from '../src/index.js';

const { signal } = new AbortController();
const wiki = { id: 'org.example.Wiki', name: 'Wiki', words: ['wiki', 'вики'] };

it('gives a query to the program that its first word names, and trusts no answer', async () => {
  const open = vi.fn();
  const ask = vi.fn(async (): Promise<unknown> => [
    { key: 'Cat', title: 'Cats', text: 'They purr.' },
    { key: 'no title' },
    'nothing',
  ]);
  const provider = bundles({ programs: () => [wiki], ask, open });
  expect(provider.takes?.('wiki')).toBe(false);
  expect(provider.takes?.('other cats')).toBe(false);
  expect(provider.takes?.('Вики cats')).toBe(true);
  const told: (readonly Found[])[] = [];
  const found = await provider.search('wiki big cats', signal, (part) => told.push(part));
  expect(ask).toHaveBeenCalledWith(wiki.id, 'big cats', signal);
  expect(told[0]).toHaveLength(1);
  expect(found.map(({ title }) => title)).toEqual(['Search Wiki for “big cats”', 'Cats']);
  for (const { actions } of found) await actions[0].run();
  expect(open.mock.calls.map(([, what]: unknown[]) => what)).toEqual([
    ['yuzu:search/big%20cats'],
    ['yuzu:found/Cat'],
  ]);
});

it('offers to open a program that does not run', async () => {
  const provider = bundles({ programs: () => [wiki], ask: async () => null, open: vi.fn() });
  expect(await provider.search('wiki cats', signal, vi.fn())).toHaveLength(1);
});
