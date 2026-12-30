/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { groupOf, groupsOf } from '../../src/view/apps/groups.js';

it('puts a program into one group by what it is first of all', () => {
  expect(groupOf(['Office', 'Email']).id).toBe('work');
  expect(groupOf(['Utility', 'Graphics']).id).toBe('tools');
  expect(groupOf(['Utility', 'Development']).id).toBe('develop');
  expect(groupOf(['Network', 'InstantMessaging']).id).toBe('social');
  expect(groupOf([]).id).toBe('other');
  expect(groupOf().id).toBe('other');
});

it('names only the groups that have programs, always in one order', () => {
  const apps = [
    { categories: ['Game'] },
    {},
    { categories: ['Office'] },
    { categories: ['Office'] },
  ];
  expect(groupsOf(apps).map(({ id }) => id)).toEqual(['work', 'play', 'other']);
  expect(groupsOf([])).toEqual([]);
});
