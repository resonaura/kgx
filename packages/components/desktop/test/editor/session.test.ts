/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  editorMenus,
  EditorSession,
  writeDocx,
  type EditorDisk,
  type EditorHost,
} from '../../src/programs/editor/index.js';
import { extractOutline, documentStats } from '../../src/programs/editor/model/outline.js';
import { blockText } from '../../src/programs/editor/model/runs.js';
import { blocksToSource, textBlock } from '../../src/programs/editor/model/types.js';
import { highlightColor } from '../../src/programs/editor/surface/look.js';

function createTestHost(files: Record<string, Uint8Array> = {}): {
  host: EditorHost;
  saved: { name: string; bytes: Uint8Array; mime: string }[];
  diskFiles: Map<string, Uint8Array>;
} {
  const saved: { name: string; bytes: Uint8Array; mime: string }[] = [];
  const diskFiles = new Map<string, Uint8Array>(Object.entries(files));
  const disk: EditorDisk = {
    places: [{ id: 'docs', label: 'Documents', path: '/Documents', icon: 'file' }],
    list: async (folder) =>
      [...diskFiles.keys()]
        .filter((p) => p.startsWith(`${folder}/`))
        .map((path) => ({ path, name: path.split('/').pop() ?? '', kind: 'file' as const })),
    read: async (path) => {
      const data = diskFiles.get(path);
      if (!data) throw new Error(`Missing ${path}`);
      return data;
    },
    write: async (path, data) => {
      diskFiles.set(path, data);
    },
  };
  const host: EditorHost = {
    open: async () => [],
    save: async (name, bytes, mime) => {
      saved.push({ name, bytes, mime });
    },
    copy: vi.fn(),
    openLink: vi.fn(),
    print: vi.fn(),
    disk,
  };
  return { host, saved, diskFiles };
}

describe('EditorSession and theme tokens', () => {
  it('resolves all rich highlight swatches strictly from KGX semantic theme tokens', () => {
    expect(highlightColor('gold', 0.35)).toEqual({
      kind: 'token',
      name: 'hueYellow',
      alpha: 0.35,
    });
    expect(highlightColor('pink', 0.4)).toEqual({ kind: 'token', name: 'hueRose', alpha: 0.4 });
    expect(highlightColor('mint', 0.4)).toEqual({ kind: 'token', name: 'hueGreen', alpha: 0.4 });
    expect(highlightColor('blue', 0.4)).toEqual({ kind: 'token', name: 'hueBlue', alpha: 0.4 });
    expect(highlightColor('orange', 0.4)).toEqual({
      kind: 'token',
      name: 'hueOrange',
      alpha: 0.4,
    });
  });

  it('opens code, Markdown, and DOCX files from disk, detects language, and saves updates back', async () => {
    const docxBytes = await writeDocx([textBlock('title', 'Spec'), textBlock('body', 'Body text')]);
    const { host, diskFiles } = createTestHost({
      '/Documents/app.ts': new TextEncoder().encode(
        'export function hello(): number {\n  return 42;\n}\n',
      ),
      '/Documents/guide.md': new TextEncoder().encode('# Guide\n\nHello **world**'),
      '/Documents/spec.docx': docxBytes,
    });
    const session = new EditorSession(host);

    const tsTab = await session.openPath('/Documents/app.ts');
    expect(tsTab?.mode).toBe('code');
    expect(tsTab?.language).toBe('typescript');
    expect(tsTab?.indent).toEqual({ useTabs: false, width: 2 });

    const mdTab = await session.openPath('/Documents/guide.md');
    expect(mdTab?.mode).toBe('code');
    expect(mdTab?.language).toBe('markdown');
    expect(mdTab?.markdownView).toBe('split');

    const docxTab = await session.openPath('/Documents/spec.docx');
    expect(docxTab?.mode).toBe('rich');
    expect(docxTab?.format).toBe('docx');
    expect(blockText(docxTab!.writer.state().draft.blocks[0]!)).toBe('Spec');

    await session.saveActive();
    expect(diskFiles.get('/Documents/spec.docx')?.byteLength).toBeGreaterThan(100);
    expect(session.activeTab().dirty).toBe(false);
  });

  it('auto-detects code language dynamically as user types into an untitled plain file', () => {
    vi.useFakeTimers();
    const { host } = createTestHost();
    const session = new EditorSession(host);
    const tab = session.newDocument('plain');
    expect(tab.language).toBe('plaintext');

    tab.writer.type(
      0,
      'pub struct Node {\n  pub value: i32,\n}\nfn main() {\n  let mut x = 1;\n}',
      {
        mode: 'plain',
        indent: tab.indent,
        autoClosePairs: false,
        smartIndent: false,
      },
    );
    vi.advanceTimersByTime(350);
    expect(session.activeTab().mode).toBe('code');
    expect(session.activeTab().language).toBe('rust');
    vi.useRealTimers();
  });

  it('converts between Rich Text and Plain/Code mode cleanly', () => {
    const { host } = createTestHost();
    const session = new EditorSession(host);
    expect(session.activeTab().mode).toBe('rich');
    session.toggleRichPlain();
    expect(session.activeTab().mode).not.toBe('rich');
    session.toggleRichPlain();
    expect(session.activeTab().mode).toBe('rich');
  });

  it('supports Find & Replace with case-sensitivity, whole-word, regex, and Replace All', async () => {
    const { host } = createTestHost();
    const session = new EditorSession(host);
    await session.openBytes('notes.txt', new TextEncoder().encode('cat catalog CAT\ncat'));
    session.openFind(true);
    session.setFind({ query: 'cat', wholeWord: true, caseSensitive: false });
    expect(session.hits()).toHaveLength(3);

    session.setFind({ caseSensitive: true });
    expect(session.hits()).toHaveLength(2);

    session.setFind({ replace: 'dog' });
    session.replaceAll();
    expect(blocksToSource(session.activeTab().writer.state().draft.blocks)).toBe(
      'dog catalog CAT\ndog',
    );
  });

  it('extracts outline items for code & rich documents, computes stats, and builds menus', async () => {
    const { host } = createTestHost();
    const session = new EditorSession(host);
    await session.openBytes(
      'mod.ts',
      new TextEncoder().encode('export interface Widget {}\nexport function render() {}\n'),
    );
    const blocks = session.activeTab().writer.state().draft.blocks;
    const outline = extractOutline(blocks, 'code', 'typescript');
    expect(outline.map((item) => item.label)).toEqual(['Widget', 'render']);
    expect(documentStats(blocks).words).toBeGreaterThanOrEqual(5);

    const menus = editorMenus(session);
    expect(menus.map((m) => m.label)).toEqual(['File', 'Edit', 'Format', 'View', 'Language']);
  });
});
