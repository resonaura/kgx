/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { matchName, otherLayouts } from '../src/index.js';

const best = (query: string, names: Readonly<Record<string, readonly string[]>>): string[] =>
  Object.entries(names)
    .map(([name, more]) => ({ name, score: matchName(query, name, more) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ name }) => name);

const APPS = {
  Settings: ['настройки', 'preferences'],
  Notes: ['заметки'],
  Calendar: ['календарь'],
  Calculator: ['math'],
  'Text Editor': [],
  'Café Guide': [],
};

describe('what a person means by a few letters', () => {
  it.each([
    ['set', 'Settings'],
    ['ыуеештпы', 'Settings'],
    ['yfcnhjqrb', 'Settings'],
    ['заметки', 'Notes'],
    ['pfvtnrb', 'Notes'],
    ['calcualtor', 'Calculator'],
    ['calander', 'Calendar'],
    ['te', 'Text Editor'],
    ['ed te', 'Text Editor'],
    ['cafe', 'Café Guide'],
  ])('takes %s for %s', (query, name) => {
    expect(best(query, APPS)[0]).toBe(name);
  });

  it('puts a name before other words for it, and nothing in place of nothing', () => {
    expect(matchName('notes', 'Notes')).toBe(1);
    expect(matchName('notes', 'Paper', ['notes'])).toBeLessThan(0.9);
    expect(matchName('  ', 'Notes')).toBe(0);
    expect(matchName('zz', 'Notes')).toBe(0);
    // Two letters are too few to guess at a slip.
    expect(matchName('nx', 'Notes')).toBe(0);
  });

  it('knows both alphabets under the keys', () => {
    expect(otherLayouts('ghbdtn')).toContain('привет');
    expect(otherLayouts('ghbdsn')).toContain('привіт');
  });
});
