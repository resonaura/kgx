/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { detectDocument } from '../../src/programs/editor/model/detect.js';
import {
  breakCodeLine,
  commentCodeLines,
  duplicateLines,
  indentCodeLines,
  moveLines,
  smartBackspace,
} from '../../src/programs/editor/model/edit.js';
import {
  computeSmartEnter,
  convertIndentation,
  detectIndentation,
  findMatchingBracket,
} from '../../src/programs/editor/model/indent.js';
import { blockText } from '../../src/programs/editor/model/runs.js';
import { sourceToBlocks, type Draft } from '../../src/programs/editor/model/types.js';
import { EditorWriter } from '../../src/programs/editor/model/writer.js';
import { splitCodeLine } from '../../src/programs/editor/surface/words.js';

const draftOf = (source: string, line = 0, at = 0): Draft => {
  const blocks = sourceToBlocks(source);
  const block = blocks[line] ?? blocks[0]!;
  return { blocks, choice: { anchor: { block: block.id, at }, head: { block: block.id, at } } };
};

describe('automatic language & format detection', () => {
  it('detects rich documents, code files, and special filenames by name', () => {
    expect(detectDocument('letter.rtf', '')).toMatchObject({ mode: 'rich', format: 'rtf' });
    expect(detectDocument('spec.docx', '')).toMatchObject({ mode: 'rich', format: 'docx' });
    expect(detectDocument('legacy.doc', '')).toMatchObject({ mode: 'rich', format: 'doc' });
    expect(detectDocument('notes.odt', '')).toMatchObject({ mode: 'rich', format: 'odt' });
    expect(detectDocument('README.md', '')).toMatchObject({
      mode: 'code',
      format: 'md',
      language: 'markdown',
    });
    expect(detectDocument('main.rs', '')).toMatchObject({ mode: 'code', language: 'rust' });
    expect(detectDocument('app.tsx', '')).toMatchObject({ mode: 'code', language: 'typescript' });
    expect(detectDocument('Dockerfile', '')).toMatchObject({
      mode: 'code',
      language: 'dockerfile',
    });
    expect(detectDocument('Makefile', '')).toMatchObject({ mode: 'code', language: 'makefile' });
  });

  it('detects languages by shebang even on untitled or .txt files', () => {
    expect(detectDocument('Untitled.txt', '#!/usr/bin/env python3\nprint("hi")')).toMatchObject({
      mode: 'code',
      language: 'python',
      confidence: 'shebang',
    });
    expect(detectDocument('script.txt', '#!/bin/bash\necho hi')).toMatchObject({
      mode: 'code',
      language: 'bash',
      confidence: 'shebang',
    });
  });

  it('auto-detects code and Markdown from content heuristics without false positives on prose', () => {
    expect(
      detectDocument(
        'Untitled.txt',
        'export interface User {\n  readonly id: string;\n  readonly name: string;\n}',
      ),
    ).toMatchObject({ mode: 'code', language: 'typescript' });

    expect(
      detectDocument(
        'Untitled.txt',
        'pub struct Point { pub x: f32 }\nfn main() {\n  let mut a = 1;\n}',
      ),
    ).toMatchObject({ mode: 'code', language: 'rust' });

    expect(
      detectDocument(
        'Untitled.txt',
        'from pathlib import Path\ndef run(x: int) -> int:\n    return x + 1\n',
      ),
    ).toMatchObject({ mode: 'code', language: 'python' });

    expect(detectDocument('Untitled.txt', '{"name": "yuzuos", "version": 1}')).toMatchObject({
      mode: 'code',
      language: 'json',
    });

    expect(
      detectDocument('Untitled.txt', '# Release Plan\n\n- [x] Ship **Editor**\n- [ ] Party'),
    ).toMatchObject({ mode: 'code', format: 'md', language: 'markdown' });

    // Ordinary prose stays plain text!
    expect(
      detectDocument('Untitled.txt', 'Привет! Сегодня отличная погода, пойду прогуляюсь в парке.'),
    ).toMatchObject({ mode: 'plain', language: 'plaintext' });
  });
});

describe('smart indentation, brackets, and hanging-indent wrapping', () => {
  it('detects 2-space, 4-space, and tab indentation styles from source', () => {
    expect(detectIndentation('fn a() {\n  let x = 1;\n  if true {\n    x\n  }\n}')).toEqual({
      useTabs: false,
      width: 2,
    });
    expect(detectIndentation('def f():\n    if True:\n        return 1\n')).toEqual({
      useTabs: false,
      width: 4,
    });
    expect(detectIndentation('func main() {\n\tfmt.Println("hi")\n}')).toMatchObject({
      useTabs: true,
    });
  });

  it('preserves indent, increases indent after block openers, and expands bracket pairs on Enter', () => {
    const spaces2 = { useTabs: false, width: 2 as const };
    // Preserve indent
    const plain = computeSmartEnter('    const x = 1;', 16, spaces2, 'typescript');
    expect(plain.insertedLines).toEqual(['    ']);
    expect(plain.caretColumn).toBe(4);

    // Increase after `{`
    const openBrace = computeSmartEnter('  if (ok) {', 11, spaces2, 'typescript');
    expect(openBrace.insertedLines).toEqual(['    ']);
    expect(openBrace.caretColumn).toBe(4);

    // Split `{|}` into 3 aligned lines
    const pair = computeSmartEnter('  function run() {}', 18, spaces2, 'typescript');
    expect(pair.beforeLine).toBe('  function run() {');
    expect(pair.insertedLines).toEqual(['    ', '  }']);
    expect(pair.caretLineOffset).toBe(0);
    expect(pair.caretColumn).toBe(4);

    // Python colon indent
    const py = computeSmartEnter('  def calc(x):', 14, { useTabs: false, width: 4 }, 'python');
    expect(py.insertedLines).toEqual(['      ']);
    expect(py.caretColumn).toBe(6);

    // Markdown list continuation + auto-increment numbering + clear empty marker
    const mdNum = computeSmartEnter('  1. First', 10, spaces2, 'markdown');
    expect(mdNum.insertedLines).toEqual(['  2. ']);
    const mdEmpty = computeSmartEnter('  - ', 4, spaces2, 'markdown');
    expect(mdEmpty.beforeLine).toBe('');
    expect(mdEmpty.insertedLines).toEqual([]);
  });

  it('handles auto-close pairs, skip-over, auto-dedent on `}`, and smart backspace', () => {
    const opts = {
      mode: 'code' as const,
      indent: { useTabs: false, width: 2 as const },
      autoClosePairs: true,
      smartIndent: true,
    };
    const writer = new EditorWriter(sourceToBlocks('fn main() '), () => undefined);
    writer.choose({
      anchor: { block: writer.state().draft.blocks[0]!.id, at: 10 },
      head: { block: writer.state().draft.blocks[0]!.id, at: 10 },
    });
    writer.type(0, '{', opts);
    expect(blockText(writer.state().draft.blocks[0]!)).toBe('fn main() {}');
    // Enter expands `{|}`
    writer.act((d) => breakCodeLine(d, opts.indent, 'rust', true));
    expect(writer.state().draft.blocks.map(blockText)).toEqual(['fn main() {', '  ', '}']);

    // Typing `}` on an indented empty line auto-dedents one level
    const writer2 = new EditorWriter(sourceToBlocks('    '), () => undefined);
    const id2 = writer2.state().draft.blocks[0]!.id;
    writer2.choose({ anchor: { block: id2, at: 4 }, head: { block: id2, at: 4 } });
    writer2.type(0, '}', opts);
    expect(blockText(writer2.state().draft.blocks[0]!)).toBe('  }');

    // Smart backspace removes full space indent stop
    const bs = smartBackspace(draftOf('    x', 0, 4), opts.indent, true);
    expect(blockText(bs.blocks[0]!)).toBe('  x');
    expect(bs.choice.head.at).toBe(2);
  });

  it('supports multi-line indent/outdent, comments, line move/duplicate, bracket match, and conversion', () => {
    const d = draftOf('const a = 1;\nconst b = 2;', 0, 0);
    const selected: Draft = {
      blocks: d.blocks,
      choice: {
        anchor: { block: d.blocks[0]!.id, at: 0 },
        head: { block: d.blocks[1]!.id, at: 5 },
      },
    };
    const indented = indentCodeLines(selected, { useTabs: false, width: 2 }, 1);
    expect(indented.blocks.map(blockText)).toEqual(['  const a = 1;', '  const b = 2;']);
    const outdented = indentCodeLines(indented, { useTabs: false, width: 2 }, -1);
    expect(outdented.blocks.map(blockText)).toEqual(['const a = 1;', 'const b = 2;']);

    const commented = commentCodeLines(selected, 'python');
    expect(commented.blocks.map(blockText)).toEqual(['# const a = 1;', '# const b = 2;']);
    const uncommented = commentCodeLines(commented, 'python');
    expect(uncommented.blocks.map(blockText)).toEqual(['const a = 1;', 'const b = 2;']);

    const moved = moveLines(d, 1);
    expect(moved.blocks.map(blockText)).toEqual(['const b = 2;', 'const a = 1;']);
    const duped = duplicateLines(d);
    expect(duped.blocks.map(blockText)).toEqual(['const a = 1;', 'const a = 1;', 'const b = 2;']);

    expect(findMatchingBracket(['function f() {', '  return (1 + 2);', '}'], 0, 13)).toEqual([
      { line: 0, at: 13 },
      { line: 2, at: 0 },
    ]);

    expect(convertIndentation(['  a', '    b'], 2, { useTabs: false, width: 4 })).toEqual([
      '    a',
      '        b',
    ]);
  });

  it('splits indented code lines cleanly into a non-wrapping indent prefix and wrappable content words', () => {
    const raw = '    const total = alpha + beta;';
    const split = splitCodeLine(
      raw,
      [
        { role: 'plain', text: '    ' },
        { role: 'keyword', text: 'const' },
        { role: 'plain', text: ' total = alpha + beta;' },
      ],
      2,
      false,
      true,
    );
    expect(split.indentWord).not.toBeNull();
    expect(split.indentWord?.from).toBe(0);
    expect(split.indentWord?.to).toBe(4);
    expect(split.indentGuides).toBe(2);
    expect(split.contentWords[0]?.from).toBe(4);
    expect(split.contentWords.at(-1)?.to).toBe(raw.length);
  });
});
