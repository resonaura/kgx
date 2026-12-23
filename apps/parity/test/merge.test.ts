/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { joinReports, type Report } from '../src/merge.ts';

const left = (part: readonly [number, number], name: string): Report => ({
  results: [{ renderer: 'mobile', id: name, width: 390, mode: 'dark', state: 'rest' }],
  drawn: { part, components: ['Button', name], doubled: [`${name}: Card`] },
});

describe('reports of a shared run', () => {
  it('add up to one run, in any order', () => {
    const { results, drawn } = joinReports([left([2, 2], 'Tabs'), left([1, 2], 'Menu')]);
    expect(results.map(({ id }) => id)).toEqual(['Tabs', 'Menu']);
    expect(drawn.components).toEqual(['Button', 'Tabs', 'Menu']);
    expect(drawn.doubled).toEqual(['Tabs: Card', 'Menu: Card']);
  });

  it('are refused when a part is missing, there twice, or of another run', () => {
    expect(() => joinReports([])).toThrow('No reports');
    expect(() => joinReports([left([1, 3], 'A'), left([3, 3], 'B')])).toThrow('part 2 of 3');
    expect(() => joinReports([left([1, 2], 'A'), left([1, 2], 'B')])).toThrow('there twice');
    expect(() => joinReports([left([1, 2], 'A'), left([2, 3], 'B')])).toThrow('another run');
  });
});
