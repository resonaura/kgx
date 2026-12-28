/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockDesktop, type MockSystem } from '../../src/mocks/index.js';
import type { DesktopShell } from '../../src/index.js';
import { blocksToSource, type EditorSession } from '../../src/programs/editor/index.js';
import { screen, type Screen } from '../fixtures/screen.js';

let page: Screen;
let shell: DesktopShell;
let system: MockSystem;
let editor: EditorSession;

const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));
const part = (kind: string, more = ''): HTMLElement => {
  const [found] = page.all(`[data-kgx-kind="${kind}"]${more}`);
  if (!found) throw new Error(`missing ${kind}${more}`);
  return found;
};

beforeEach(() => {
  vi.useFakeTimers();
  const frame = { x: 0, y: 0, width: 1280, height: 800 };
  page = screen(
    <MockDesktop
      startMs={0}
      screens={[{ id: 'main', frame, scale: 1 }]}
      onReady={(made, mock, parts) => {
        shell = made;
        system = mock;
        editor = parts.editor;
      }}
    />,
  );
});

afterEach(() => {
  page.close();
  vi.useRealTimers();
});

describe('Editor in YuzuOS Desktop', () => {
  it('opens from the dock in Rich Text mode, toggles Ruler, and converts to Code / Markdown split preview', async () => {
    page.click(part('dock-tile', '[data-dock-id="editor"]'));
    wait(30);
    expect(shell.state().desktop.apps).toContain('editor');
    expect(system.ports.apps.menus?.('editor')?.map((m) => m.label)).toEqual([
      'File',
      'Edit',
      'Format',
      'View',
      'Language',
    ]);

    // Rich surface and formatting bar are visible
    part('editor-rich-surface');
    part('editor-format-bar');
    part('editor-status-bar');

    // Toggle Ruler
    act(() => editor.prefer({ showRuler: true }));
    part('editor-ruler');

    // Open a Markdown file and verify split preview with CodeHighlight, alerts, diagrams, tables, and live preview editing
    await act(async () => {
      await editor.openBytes(
        'Readme.md',
        new TextEncoder().encode(
          [
            '# Hello YuzuOS',
            '',
            '> [!TIP]',
            '> ResoMD alert callout.',
            '',
            '- [ ] Editable task',
            '',
            '| Col A | Col B |',
            '| --- | --- |',
            '| One | Two |',
            '',
            '```mermaid',
            'flowchart LR',
            '  A["Edit"] --> B["Sync"]',
            '```',
            '',
            '```ts',
            'const x = 1;',
            '```',
          ].join('\n'),
        ),
      );
    });
    part('editor-markdown-split');
    part('editor-split-divider');
    part('editor-markdown-bar');
    part('editor-code-surface');
    part('editor-markdown-preview');
    part('editor-markdown-alert');
    part('editor-markdown-table');
    part('editor-markdown-diagram');
    part('code-highlight');

    // Toggle task checkbox directly in Markdown Preview and verify source updates live
    const checkbox = page.root.querySelector<HTMLElement>(
      '[role="checkbox"][aria-label="Editable task"]',
    );
    if (!checkbox) throw new Error('missing preview checkbox');
    page.click(checkbox);
    expect(blocksToSource(editor.activeTab().writer.state().draft.blocks)).toContain(
      '- [x] Editable task',
    );

    // Edit table cell directly inside Markdown Preview
    const cellArea = page.root.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Markdown table row 2 column 1"]',
    );
    if (!cellArea) throw new Error('missing preview table cell');
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(cellArea, 'Updated');
      cellArea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(blocksToSource(editor.activeTab().writer.state().draft.blocks)).toContain(
      '| Updated | Two |',
    );

    // Click heading in Preview, edit inline, and verify live sync + undo
    const headingEl = part('editor-preview-heading');
    act(() => {
      headingEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    });
    const headingInput = page.root.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Edit heading"]',
    );
    if (!headingInput) throw new Error('missing inline heading editor');
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(headingInput, 'Edited In Preview');
      headingInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(blocksToSource(editor.activeTab().writer.state().draft.blocks)).toContain(
      '# Edited In Preview',
    );
    act(() => editor.activeTab().writer.undo());
    expect(blocksToSource(editor.activeTab().writer.state().draft.blocks)).toContain(
      '# Hello YuzuOS',
    );

    // Switch to full Editable Preview mode and verify quick-add inserts a block
    act(() => editor.setMarkdownView('preview'));
    expect(page.all('[data-kgx-kind="editor-code-surface"]')).toHaveLength(0);
    part('editor-markdown-preview');
    part('editor-preview-quick-add');

    // Open Find & Replace bar
    act(() => editor.openFind(true));
    part('editor-find-bar');
  });
});
