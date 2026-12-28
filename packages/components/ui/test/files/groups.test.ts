/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { gridOf, groupFiles, lineAway } from '../../src/primitives/navigation/files/groups.js';

const NOW = new Date(2026, 11, 25, 9).valueOf();
const at = (year: number, month: number, day: number, hour = 23): number =>
  new Date(year, month - 1, day, hour).valueOf();
const file = (name: string, more: object = {}) => ({ id: name, name, ...more });

it('gathers by days of the calendar, and keeps the order inside', () => {
  const items = [
    file('old', { modified: at(2024, 2, 1) }),
    file('b', { modified: at(2026, 12, 25, 1) }),
    file('a', { modified: at(2026, 12, 25, 8) }),
    file('late', { modified: at(2026, 12, 24) }),
    file('week', { modified: at(2026, 12, 18, 0) }),
    file('month', { modified: at(2026, 12, 17) }),
    file('year', { modified: at(2026, 3, 1) }),
    file('none'),
  ];
  const groups = groupFiles(items, 'modified', NOW).map(({ label, items: all }) => [
    label,
    all.map(({ name }) => name).join(),
  ]);
  expect(groups).toEqual([
    ['Today', 'b,a'],
    ['Yesterday', 'late'],
    ['Previous 7 Days', 'week'],
    ['Previous 30 Days', 'month'],
    ['2026', 'year'],
    ['2024', 'old'],
    ['No Date', 'none'],
  ]);
});

it('gathers by size, kind and tag, and not at all', () => {
  const items = [
    file('folder', { children: [] }),
    file('small', { size: 10, kind: 'Text', tags: ['Work', 'Red'] }),
    file('large', { size: 2e9, kind: 'Movie' }),
  ];
  const labels = (by?: 'size' | 'kind' | 'tags') => groupFiles(items, by).map(({ label }) => label);
  expect(labels('size')).toEqual(['Folders', 'Over 1 GB', 'Under 10 KB']);
  expect(labels('kind')).toEqual(['Folders', 'Movie', 'Text']);
  expect(labels('tags')).toEqual(['Work', 'No Tags']);
  expect(groupFiles(items, undefined)).toEqual([{ items }]);
});

it('goes up and down between groups of any length', () => {
  const some = (count: number) => ({
    items: Array.from({ length: count }, (_, index) => file(String(index))),
  });
  // Lines of 0 1 2, 3 4, then 5, then 6 7 8.
  const groups = [some(5), some(1), some(3)];
  expect(lineAway(groups, 3, 2, 1)).toBe(4);
  expect(lineAway(groups, 3, 4, 1)).toBe(5);
  expect(lineAway(groups, 3, 5, 1)).toBe(6);
  expect(lineAway(groups, 3, 8, -1)).toBe(5);
  expect(lineAway(groups, 3, 1, -1)).toBe(1);
  expect(lineAway(groups, 3, 7, 1)).toBe(7);
  expect(gridOf(580)).toEqual({ count: 5, width: 114, height: 116 });
  expect(gridOf(580, 160).count).toBe(2);
  // Larger type makes rows higher by two lines of a name, and never lower.
  expect(gridOf(580, 60, false, 2).height).toBe(151);
  expect(gridOf(580, 60, false, 0.8).height).toBe(116);
});
