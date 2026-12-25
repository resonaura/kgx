/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { caret } from '../../src/programs/notes/text/choice.js';
import {
  breakLine,
  erase,
  insertBlocks,
  insertText,
  takeBack,
} from '../../src/programs/notes/text/edit.js';
import { writeHtml } from '../../src/programs/notes/text/html.js';
import { readMarkdown, writeMarkdown, writePlain } from '../../src/programs/notes/text/markdown.js';
import { blockText } from '../../src/programs/notes/text/runs.js';
import { check, insertTable, setKind, toggle } from '../../src/programs/notes/text/style.js';
import { resultsOf, workOut } from '../../src/programs/notes/text/sums.js';
import { textBlock, type Block, type Draft } from '../../src/programs/notes/text/types.js';
import { Writer } from '../../src/programs/notes/text/writer.js';

const nameOf = (file: string): string => file;
const lines = (blocks: readonly Block[]): readonly string[] =>
  blocks.map((block) => (block.type === 'text' ? `${block.kind}:${blockText(block)}` : block.type));

/** A draft of these blocks with the caret in the last one. */
const at = (place: number, ...blocks: readonly Block[]): Draft => ({
  blocks,
  choice: caret({ block: blocks.at(-1)?.id ?? '', at: place }),
});

describe('writing a note', () => {
  it('goes on in a list, ends it at an empty item, and starts a plain line after a title', () => {
    const item = breakLine(at(5, textBlock('bullet', 'bread')));
    expect(lines(item.blocks)).toEqual(['bullet:bread', 'bullet:']);
    expect(lines(breakLine(item).blocks)).toEqual(['bullet:bread', 'body:']);
    expect(lines(breakLine(at(3, textBlock('title', 'Tea'))).blocks)).toEqual([
      'title:Tea',
      'body:',
    ]);
  });

  it('splits a line at the caret and joins it again', () => {
    const line = textBlock('body', [
      { text: 'one ', marks: {} },
      { text: 'two', marks: { bold: true } },
    ]);
    const split = breakLine(at(4, line));
    expect(lines(split.blocks)).toEqual(['body:one ', 'body:two']);
    const [joined] = erase(split, 'letter', -1).blocks;
    expect(joined).toEqual(line);
  });

  it('deletes a whole letter however many units it takes', () => {
    const family = '👩‍👩‍👧';
    const draft = at(1 + family.length, textBlock('body', `a${family}`));
    expect(lines(erase(draft, 'letter', -1).blocks)).toEqual(['body:a']);
    expect(lines(takeBack(at(2, textBlock('body', 'ab')), 5).blocks)).toEqual(['body:']);
  });

  it('writes over what is chosen, across lines, and takes pasted lines', () => {
    const [first, last] = [textBlock('body', 'first line'), textBlock('body', 'last line')];
    const chosen: Draft = {
      blocks: [first, last],
      // Chosen from the end to the start.
      choice: { anchor: { block: last.id, at: 4 }, head: { block: first.id, at: 5 } },
    };
    expect(lines(insertText(chosen, '!').blocks)).toEqual(['body:first! line']);
    expect(lines(insertText(at(1, textBlock('body', 'ab')), '1\r\n2').blocks)).toEqual([
      'body:a1',
      'body:2b',
    ]);
  });

  it('puts copied blocks in the middle of a line without losing its end', () => {
    const copied = [textBlock('body', 'X'), textBlock('check', 'Y')];
    const draft = insertBlocks(at(1, textBlock('body', 'ab')), copied);
    expect(lines(draft.blocks)).toEqual(['body:aX', 'check:Yb']);
    expect(new Set(draft.blocks.map(({ id }) => id)).size).toBe(2);
    expect(draft.blocks.some(({ id }) => copied.some((block) => block.id === id))).toBe(false);
  });

  it('chooses a table before it deletes it, and always has a line after it', () => {
    const table = insertTable(at(1, textBlock('body', 'a')));
    expect(lines(table.blocks)).toEqual(['body:a', 'table', 'body:']);
    const chosen = erase(table, 'letter', -1);
    expect(chosen.blocks.some(({ type }) => type === 'table')).toBe(true);
    const gone = erase(chosen, 'letter', -1);
    expect(gone.blocks.some(({ type }) => type === 'table')).toBe(false);
    expect(gone.blocks.length).toBeGreaterThan(0);
  });

  it('puts what is done below what is not, with what belongs to it', () => {
    const [a, inner, b] = [
      textBlock('check', 'a'),
      textBlock('check', 'inner', { indent: 1 }),
      textBlock('check', 'b'),
    ];
    const draft = at(0, a, inner, b);
    expect(lines(check(draft, [a.id], true).blocks)).toEqual(['check:b', 'check:a', 'check:inner']);
    expect(lines(check(draft, [a.id], false).blocks)).toEqual([
      'check:a',
      'check:inner',
      'check:b',
    ]);
  });
});

describe('the steps back and forth', () => {
  const written = (): { writer: Writer; changed: ReturnType<typeof vi.fn>; later: () => void } => {
    let now = 0;
    const changed = vi.fn();
    const writer = new Writer([textBlock('body')], changed, () => now);
    return { writer, changed, later: () => (now += 5000) };
  };
  const shown = (writer: Writer): readonly string[] => lines(writer.state().draft.blocks);

  it('undoes a word at once, and what came after a pause on its own', () => {
    const { writer, changed, later } = written();
    for (const letter of 'tea') writer.type(0, letter);
    later();
    for (const letter of ' now') writer.type(0, letter);
    writer.undo();
    expect(shown(writer)).toEqual(['body:tea']);
    writer.undo();
    expect(shown(writer)).toEqual(['body:']);
    expect(writer.state().canUndo).toBe(false);
    writer.redo();
    writer.redo();
    expect(shown(writer)).toEqual(['body:tea now']);
    expect(changed).toHaveBeenLastCalledWith(writer.state().draft.blocks);
  });

  it('forgets what could be done again when something else is written', () => {
    const { writer } = written();
    writer.type(0, 'a');
    writer.undo();
    writer.type(0, 'b');
    expect(writer.state().canRedo).toBe(false);
  });

  it('replaces the letters that a keyboard corrects or composes', () => {
    const { writer } = written();
    writer.type(0, 'teh');
    writer.type(2, 'he');
    expect(shown(writer)).toEqual(['body:the']);
  });

  it('makes a list of a line that begins as one, and undoes only that', () => {
    const { writer } = written();
    writer.type(0, '*');
    expect(writer.type(0, ' ')).toBe(true);
    expect(shown(writer)).toEqual(['bullet:']);
    writer.undo();
    expect(shown(writer)).toEqual(['body:* ']);
  });

  it('writes on in the style that was chosen before a letter was there', () => {
    const { writer } = written();
    writer.act((draft) => toggle(draft, 'bold'));
    writer.type(0, 'a');
    writer.act((draft) => toggle(draft, 'bold'));
    writer.type(0, 'b');
    writer.act((draft) => setKind(draft, 'heading'));
    expect(writeMarkdown(writer.state().draft.blocks, nameOf).trim()).toBe('## **a**b');
  });
});

describe('notes as text files', () => {
  const SOURCE = [
    '# Trip',
    '',
    'Meet at **8:40**, *not* later. ~~Bus~~ ==Train==. [Map](https://example.com/a)',
    '',
    '- [ ] Water',
    '- [x] Map',
    '',
    '1. One',
    '2. Two',
    '',
    '> Quiet',
    '',
    '| a | b |',
    '| --- | --- |',
    '| 1 | 2 |',
  ].join('\n');

  it('come back from Markdown as they were', () => {
    const once = writeMarkdown(readMarkdown(SOURCE), nameOf);
    expect(writeMarkdown(readMarkdown(once), nameOf)).toBe(once);
    for (const part of [
      '# Trip',
      '**8:40**',
      '*not*',
      '- [x] Map',
      '2. Two',
      '> Quiet',
      '| 1 | 2 |',
    ])
      expect(once).toContain(part);
    expect(writePlain(readMarkdown(SOURCE), nameOf)).not.toContain('**');
  });

  it('take no code and no such link into a web page', () => {
    const blocks = readMarkdown('# <script>alert(1)</script>\n\n[x](javascript:alert(1))');
    const html = writeHtml('<b>', blocks, nameOf, () => undefined);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('href="javascript');
    expect(html).not.toContain('<b></title>');
  });
});

describe('sums in a note', () => {
  it('are worked out by their rules', () => {
    expect(workOut('2 + 3 × 4')).toBe(14);
    expect(workOut('(2 + 3) * 4')).toBe(20);
    expect(workOut('2 ^ 3 ^ 2')).toBe(512);
    expect(workOut('1,200 / 4')).toBe(300);
    expect(workOut('10%')).toBeCloseTo(0.1);
    for (const wrong of ['', '2 +', '1 / 0', 'tea', '(1', '1 2']) expect(workOut(wrong)).toBeNull();
  });

  it('know the names given above them', () => {
    const [rent, sum, plain] = [
      textBlock('body', 'rent = 900'),
      textBlock('body', 'rent * 2 ='),
      textBlock('body', 'rent * 2'),
    ];
    expect([...resultsOf([rent, sum, plain])]).toEqual([[sum.id, '1,800']]);
    expect(resultsOf([sum, rent]).size).toBe(0);
  });
});
