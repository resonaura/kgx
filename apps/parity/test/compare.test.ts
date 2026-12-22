/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { compareTexts, passes, semanticDifference } from '../src/compare.ts';
import { comparePixels, type Picture } from '../src/pixels.ts';
import { decodePng, encodePng } from '../src/png.ts';
import { report } from '../src/report.ts';
import type { Known, Result, TextBox } from '../src/types.ts';

const text = (words: string, x: number, y: number): TextBox => ({
  text: words,
  x,
  y,
  width: 40,
  height: 16,
});

/** A black picture with white pixels at these places. */
function picture(width: number, height: number, white: readonly (readonly [number, number])[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let at = 3; at < data.length; at += 4) data[at] = 255;
  for (const [x, y] of white) data.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { width, height, data } satisfies Picture;
}

describe('places of texts', () => {
  it('matches equal words by where they are, in whatever order the page has them', () => {
    const expected = [text('Apple', 10, 10), text('Apple', 10, 60)];
    expect(compareTexts(expected, [text('Apple', 10, 61), text('Apple', 10, 10)]).offset).toBe(1);
  });

  it('takes a box for its letters when they begin, end or are in the middle of it', () => {
    const box = { ...text('Save', 0, 0), width: 200, height: 20 };
    const centred = { ...text('Save', 80, 2) };
    expect(compareTexts([centred], [box], true).offset).toBe(0);
    expect(compareTexts([centred], [box]).offset).toBe(80);
  });

  it('finds words that the engine laid out one by one, in capitals and over two lines', () => {
    const passed = { ...text('Passed with 0 errors.', 10, 10), width: 90, height: 40 };
    const words = [
      text('Passed ', 10, 10),
      text('WITH ', 60, 10),
      text('0 ', 60, 10),
      text('errors.', 10, 34),
    ];
    expect(compareTexts([passed], words, true).offset).toBe(0);
    expect(compareTexts([passed], words).offset).toBe(999);
  });

  it('does not forgive a text that only one side has', () => {
    expect(compareTexts([text('Save', 0, 0)], [])).toEqual({
      offset: 999,
      lines: ['- text "Save"'],
    });
    expect(compareTexts([], [text('Save', 0, 0)]).offset).toBe(999);
  });
});

describe('pictures', () => {
  it('ignores a pixel beside its place and sees a line that moved', () => {
    const line = (x: number) => Array.from({ length: 10 }, (_, y) => [x, y] as const);
    expect(comparePixels(picture(10, 10, line(4)), picture(10, 10, line(5))).ratio).toBe(0);
    expect(comparePixels(picture(10, 10, line(2)), picture(10, 10, line(6))).ratio).toBe(0.2);
  });

  it('counts in full what only one of them has', () => {
    expect(comparePixels(picture(10, 10, []), picture(10, 20, [])).ratio).toBe(0.5);
  });

  it('reads back what it writes', () => {
    const drawn = picture(3, 2, [[1, 1]]);
    const { width, height, data } = decodePng(encodePng(drawn));
    expect([width, height, [...data]]).toEqual([3, 2, [...drawn.data]]);
  });
});

describe('what a screen reader says', () => {
  it('finds a button without a name and a control that is not there', () => {
    expect(semanticDifference('- button "Close"\n- switch "Lamp"', '- button')).toEqual([
      '- - button "Close"',
      '- - switch "Lamp"',
      '+ - button',
    ]);
  });

  it('takes the nearest role of a phone for the one of a browser', () => {
    expect(
      semanticDifference(
        '- listbox:\n  - option "Hall" [selected]\n- heading "Rooms" [level=3]',
        '- list:\n  - listitem "Hall"\n- heading "Rooms" [level=1]',
      ),
    ).toEqual([]);
  });

  it('reads a drawing for the group that has the same name', () => {
    expect(
      semanticDifference('- group "Chart"', '- group "Chart":\n  - img "Chart"\n- img "Logo"'),
    ).toEqual(['+ - img "Logo"']);
  });
});

describe('a run', () => {
  const same = { pixels: 0, height: 0, text: 0, semantics: 0 };
  const moved = { ...same, height: 12 };
  const scene = {
    renderer: 'mobile',
    id: 'forms/Input',
    width: 390,
    mode: 'dark',
    state: 'rest',
  } as const;
  const name = 'forms-Input.mobile.390.dark';
  const run = (found: Pick<Result, 'difference' | 'error'>, known: Record<string, Known> = {}) =>
    report([{ ...scene, ...found }], known);

  it('passes what is the same, and what is known with a reason and no worse', () => {
    expect(run({ difference: same }).failed).toBe(false);
    expect(run({ difference: moved }, { [name]: { ...moved, reason: 'why' } }).failed).toBe(false);
  });

  it('fails on what is new, worse, unexplained, out of date or broken', () => {
    const lines = (outcome: ReturnType<typeof report>) => [
      outcome.failed,
      outcome.lines[0]?.split(' ')[0],
    ];
    const known = (difference = moved, reason = 'why') => ({ [name]: { ...difference, reason } });
    expect(lines(run({ difference: moved }))).toEqual([true, 'DIFFERS']);
    expect(lines(run({ difference: { ...same, height: 20 } }, known()))).toEqual([true, 'DIFFERS']);
    expect(lines(run({ difference: moved }, known(moved, '')))).toEqual([true, 'UNEXPLAINED']);
    expect(lines(run({ difference: same }, known()))).toEqual([true, 'FIXED']);
    expect(lines(run({ error: 'it threw' }, known()))).toEqual([true, 'BROKEN']);
  });

  it('keeps the reason when the numbers are recorded again', () => {
    const next = run({ difference: moved }, { [name]: { ...moved, height: 30, reason: 'why' } });
    expect(next.next[name]).toEqual({ ...moved, reason: 'why' });
    expect(passes(moved)).toBe(false);
  });
});
