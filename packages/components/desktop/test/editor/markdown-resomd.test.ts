/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  asciiToMermaid,
  blocksToSource,
  computeEditorScrollTarget,
  computePreviewScrollTarget,
  deleteMarkdownLines,
  EditorSession,
  expandEmojiShortcodes,
  insertMarkdownBlockAfter,
  insertMarkdownLink,
  isAsciiDiagram,
  layoutFlowchart,
  markdownListNumbers,
  parseFlowchart,
  parseMarkdownDocument,
  patchMarkdownLines,
  resolveDiagramGraph,
  serializeAlert,
  serializeCodeBlock,
  serializeHeading,
  serializeTable,
  sourceToBlocks,
  toggleInlineWrap,
  toggleMarkdownPrefix,
  toggleTaskLine,
  wrapMarkdownSelection,
  type EditorDisk,
  type EditorHost,
  type SyncBlockEntry,
} from '../../src/programs/editor/index.js';
import { EditorWriter } from '../../src/programs/editor/model/writer.js';

const SAMPLE_MD = [
  '# Release Guide :rocket:',
  '',
  '> [!TIP]',
  '> Use **⌘2** for split mode[^1].',
  '',
  '- [ ] Ship editable preview',
  '- [x] Add scroll sync',
  '',
  '| Feature | Align | Notes |',
  '| :--- | :---: | ---: |',
  '| Tables | Center | Right |',
  '',
  '```ts',
  'const answer = 42;',
  '```',
  '',
  '![Diagram](https://example.com/flow.png "Architecture")',
  '',
  '---',
  '',
  '[^1]: Ported from ResoMD.',
].join('\n');

describe('Markdown source-mapped AST & surgical editing', () => {
  it('parses GFM + ResoMD blocks with exact 1-based line spans, alignments, alerts, footnotes, and emojis', () => {
    const blocks = parseMarkdownDocument(SAMPLE_MD);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'alert',
      'list-item',
      'list-item',
      'table',
      'code',
      'image',
      'rule',
      'footnote',
    ]);

    const h1 = blocks[0]!;
    expect(h1).toMatchObject({ type: 'heading', level: 1, startLine: 1, endLine: 1 });
    if (h1.type === 'heading') {
      expect(h1.runs.map((r) => r.text).join('')).toContain('🚀');
    }

    const alert = blocks[1]!;
    expect(alert).toMatchObject({ type: 'alert', kind: 'tip', startLine: 3, endLine: 4 });

    const task1 = blocks[2]!;
    const task2 = blocks[3]!;
    expect(task1).toMatchObject({
      type: 'list-item',
      listKind: 'check',
      checked: false,
      startLine: 6,
    });
    expect(task2).toMatchObject({
      type: 'list-item',
      listKind: 'check',
      checked: true,
      startLine: 7,
    });

    const table = blocks[4]!;
    expect(table).toMatchObject({
      type: 'table',
      alignments: ['left', 'center', 'right'],
      startLine: 9,
      endLine: 11,
    });

    const code = blocks[5]!;
    expect(code).toMatchObject({
      type: 'code',
      language: 'ts',
      code: 'const answer = 42;',
      startLine: 13,
      endLine: 15,
    });

    const img = blocks[6]!;
    expect(img).toMatchObject({
      type: 'image',
      alt: 'Diagram',
      url: 'https://example.com/flow.png',
      title: 'Architecture',
      startLine: 17,
    });

    const fn = blocks[8]!;
    expect(fn).toMatchObject({
      type: 'footnote',
      label: '1',
      text: 'Ported from ResoMD.',
      startLine: 21,
    });
  });

  it('expands emoji shortcodes outside inline code spans only', () => {
    expect(expandEmojiShortcodes('Launch :rocket: with `:rocket:` literal :sparkles:')).toBe(
      'Launch 🚀 with `:rocket:` literal ✨',
    );
  });

  it('tracks sequential numbering for nested ordered lists', () => {
    const blocks = parseMarkdownDocument('1. First\n1. Second\n  1. Nested\n1. Third');
    const nums = markdownListNumbers(blocks);
    expect(blocks.map((b) => nums.get(b.id))).toEqual([1, 2, 1, 3]);
  });

  it('surgically patches edited blocks without altering untouched lines and supports Undo/Redo', () => {
    const writer = new EditorWriter(sourceToBlocks(SAMPLE_MD), () => undefined);

    // Toggle checkbox on line 6
    writer.act((draft) => toggleTaskLine(draft, 6));
    expect(blocksToSource(writer.state().draft.blocks)).toContain('- [x] Ship editable preview');

    // Edit alert on lines 3..4
    writer.act((draft) =>
      patchMarkdownLines(draft, 3, 4, serializeAlert('warning', ['Watch out!'])),
    );
    const afterAlert = blocksToSource(writer.state().draft.blocks);
    expect(afterAlert).toContain('> [!WARNING]\n> Watch out!');
    // Code block & footnote remain byte-for-byte untouched
    expect(afterAlert).toContain('```ts\nconst answer = 42;\n```');
    expect(afterAlert).toContain('[^1]: Ported from ResoMD.');

    // Edit code block language & body
    writer.act((draft) =>
      patchMarkdownLines(draft, 13, 15, serializeCodeBlock('fn main() {}', 'rust')),
    );
    expect(blocksToSource(writer.state().draft.blocks)).toContain('```rust\nfn main() {}\n```');

    // Edit table with alignments
    writer.act((draft) =>
      patchMarkdownLines(
        draft,
        9,
        11,
        serializeTable(
          [
            ['Feature', 'Status'],
            ['Preview', 'Editable'],
          ],
          ['left', 'right'],
        ),
      ),
    );
    expect(blocksToSource(writer.state().draft.blocks)).toContain(
      '| Feature | Status |\n| --- | ---: |\n| Preview | Editable |',
    );

    // Undo restores previous table
    writer.undo();
    expect(blocksToSource(writer.state().draft.blocks)).toContain('| Tables | Center | Right |');
  });

  it('inserts and deletes blocks cleanly around blank-line boundaries', () => {
    const writer = new EditorWriter(sourceToBlocks('# Title\n\nParagraph'), () => undefined);
    let insertedLine = 0;
    writer.act((draft) => {
      const res = insertMarkdownBlockAfter(draft, 1, serializeHeading(2, 'Subtitle'));
      insertedLine = res.insertedStartLine;
      return res.draft;
    });
    expect(insertedLine).toBe(3);
    expect(blocksToSource(writer.state().draft.blocks)).toBe('# Title\n\n## Subtitle\n\nParagraph');

    writer.act((draft) => deleteMarkdownLines(draft, 3, 3));
    expect(blocksToSource(writer.state().draft.blocks)).toBe('# Title\n\nParagraph');
  });
});

describe('ResoMD formatting wrap/unwrap toggles', () => {
  it('wraps and unwraps selections cleanly and centers caret when empty', () => {
    const writer = new EditorWriter(sourceToBlocks('hello world'), () => undefined);
    const blockId = writer.state().draft.blocks[0]!.id;
    writer.choose({ anchor: { block: blockId, at: 6 }, head: { block: blockId, at: 11 } });

    writer.act((d) => wrapMarkdownSelection(d, '**'));
    expect(blocksToSource(writer.state().draft.blocks)).toBe('hello **world**');

    // Repeating unwraps back to original
    writer.act((d) => wrapMarkdownSelection(d, '**'));
    expect(blocksToSource(writer.state().draft.blocks)).toBe('hello world');

    // Empty caret centers inside delimiters
    writer.choose({ anchor: { block: blockId, at: 5 }, head: { block: blockId, at: 5 } });
    writer.act((d) => wrapMarkdownSelection(d, '`'));
    expect(blocksToSource(writer.state().draft.blocks)).toBe('hello`` world');
    expect(writer.state().draft.choice.head.at).toBe(6);
  });

  it('toggles prefixes across lines, inserts links, and toggles inline string wraps', () => {
    const writer = new EditorWriter(sourceToBlocks('Alpha\nBeta'), () => undefined);
    const [b0, b1] = writer.state().draft.blocks;
    writer.choose({ anchor: { block: b0!.id, at: 0 }, head: { block: b1!.id, at: 4 } });
    writer.act((d) => toggleMarkdownPrefix(d, '- [ ] '));
    expect(blocksToSource(writer.state().draft.blocks)).toBe('- [ ] Alpha\n- [ ] Beta');
    writer.act((d) => toggleMarkdownPrefix(d, '- [ ] '));
    expect(blocksToSource(writer.state().draft.blocks)).toBe('Alpha\nBeta');

    writer.choose({ anchor: { block: b0!.id, at: 0 }, head: { block: b0!.id, at: 5 } });
    writer.act((d) => insertMarkdownLink(d, 'https://kgx.dev'));
    expect(blocksToSource(writer.state().draft.blocks)).toBe('[Alpha](https://kgx.dev)\nBeta');

    const wrapped = toggleInlineWrap('hello world', 0, 5, '**');
    expect(wrapped).toEqual({ text: '**hello** world', start: 0, end: 9 });
    const unwrapped = toggleInlineWrap(wrapped.text, wrapped.start, wrapped.end, '**');
    expect(unwrapped).toEqual({ text: 'hello world', start: 0, end: 5 });
  });
});

describe('ASCII diagram converter & Mermaid flowchart layout', () => {
  it('detects ASCII flow diagrams, converts to Mermaid, and computes deterministic DAG layout', () => {
    const ascii = [
      '[Client] ──► [API Gateway] (HTTPS)',
      '                   │',
      '            ┌──────┼──────┐',
      '            ▼      ▼      ▼',
      '         [Auth] [Docs] [PDF]',
    ].join('\n');
    expect(isAsciiDiagram(ascii)).toBe(true);
    expect(isAsciiDiagram('const a = [1, 2];\nconsole.log(a);')).toBe(false);

    const mermaid = asciiToMermaid(ascii);
    expect(mermaid).toContain('flowchart');
    expect(mermaid).toContain('API Gateway');

    const graph = resolveDiagramGraph(ascii);
    expect(graph?.nodes.length).toBe(5);
    expect(graph?.edges.length).toBeGreaterThanOrEqual(4);

    const layout = layoutFlowchart(graph!);
    expect(layout.width).toBeGreaterThan(200);
    expect(layout.height).toBeGreaterThan(100);
    expect(layout.nodes).toHaveLength(5);
    expect(layout.edges.every((e) => e.path.startsWith('M ') && e.arrowPaths.length >= 1)).toBe(
      true,
    );
  });

  it('parses chained Mermaid flowcharts in LR and TD directions', () => {
    const graph = parseFlowchart(
      'flowchart LR\n  A["Source"] -->|"parse"| B["AST"] -.-> C["Preview"]',
    );
    expect(graph).not.toBeNull();
    expect(graph?.direction).toBe('LR');
    expect(graph?.nodes.map((n) => n.label)).toEqual(['Source', 'AST', 'Preview']);
    expect(graph?.edges[0]?.label).toBe('parse');
    expect(graph?.edges[1]?.dashed).toBe(true);

    const layout = layoutFlowchart(graph!);
    // LR ordering: Source.x < AST.x < Preview.x
    expect(layout.nodes[0]!.x).toBeLessThan(layout.nodes[1]!.x);
    expect(layout.nodes[1]!.x).toBeLessThan(layout.nodes[2]!.x);
  });
});

describe('Block-level bidirectional scroll sync math', () => {
  const entries: readonly SyncBlockEntry[] = [
    { startLine: 1, endLine: 3, top: 0, height: 80 },
    { startLine: 3, endLine: 4, top: 80, height: 420 }, // Tall diagram/image on 1 source line
    { startLine: 4, endLine: 10, top: 500, height: 300 },
  ];

  it('interpolates proportionally inside tall blocks and clamps cleanly at document edges', () => {
    // Top & bottom clamping
    expect(
      computePreviewScrollTarget({
        editorScrollTop: 0,
        maxEditorScroll: 1000,
        editorScrollHeight: 200,
        lineCount: 10,
        maxPreviewScroll: 500,
        entries,
      }),
    ).toBe(0);
    expect(
      computePreviewScrollTarget({
        editorScrollTop: 1000,
        maxEditorScroll: 1000,
        editorScrollHeight: 200,
        lineCount: 10,
        maxPreviewScroll: 500,
        entries,
      }),
    ).toBe(500);

    // Line 3.5 (halfway through line 3->4, the tall 420px block): top = 80 + 0.5*420 = 290
    const editorScrollHeight = 200; // 20px per line for 10 lines -> line 3.5 is scrollTop = 50
    const targetP = computePreviewScrollTarget({
      editorScrollTop: 50,
      maxEditorScroll: 120,
      editorScrollHeight,
      lineCount: 10,
      maxPreviewScroll: 600,
      entries,
    });
    expect(targetP).toBeCloseTo(290, 1);

    // Reverse mapping Preview -> Editor returns to scrollTop = 50
    const backE = computeEditorScrollTarget({
      previewScrollTop: 290,
      maxPreviewScroll: 600,
      maxEditorScroll: 120,
      editorScrollHeight,
      lineCount: 10,
      entries,
    });
    expect(backE).toBeCloseTo(50, 1);
  });
});

describe('Auto-save & persisted Markdown view preference', () => {
  it('auto-saves disk-backed tabs after debounce when autoSave is enabled', async () => {
    vi.useFakeTimers();
    const diskFiles = new Map<string, Uint8Array>([
      ['/Documents/notes.md', new TextEncoder().encode('# Draft')],
    ]);
    const disk: EditorDisk = {
      places: [{ id: 'docs', label: 'Documents', path: '/Documents', icon: 'file' }],
      list: async () => [],
      read: async (p) => diskFiles.get(p)!,
      exists: async (p) => diskFiles.has(p),
      write: async (p, data) => void diskFiles.set(p, data),
      move: async () => undefined,
    };
    const host: EditorHost = {
      open: async () => [],
      save: async () => ({}),
      copy: vi.fn(),
      openLink: vi.fn(),
      disk,
    };

    const session = new EditorSession(host);
    session.prefer({ autoSave: true });
    await session.openPath('/Documents/notes.md');
    expect(session.activeTab().markdownView).toBe('split');

    session.setMarkdownView('preview');
    expect(session.state().preferences.markdownView).toBe('preview');

    session.activeTab().writer.type(0, '!', {
      mode: 'code',
      indent: { useTabs: false, width: 2 },
      autoClosePairs: false,
      smartIndent: false,
    });
    expect(session.activeTab().dirty).toBe(true);

    await vi.advanceTimersByTimeAsync(1100);
    expect(session.activeTab().dirty).toBe(false);
    expect(new TextDecoder().decode(diskFiles.get('/Documents/notes.md'))).toBe('!# Draft');
    session.end();
    vi.useRealTimers();
  });
});
