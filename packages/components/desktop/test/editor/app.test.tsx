/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockDesktop, type MockSystem } from '../../src/mocks/index.js';
import type { DesktopShell } from '../../src/index.js';
import type { EditorSession } from '../../src/programs/editor/index.js';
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
      onReady={(made, mock) => {
        shell = made;
        system = mock;
      }}
      onEditorReady={(session) => {
        editor = session;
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

    // Open a Markdown file and verify split preview with CodeHighlight renders
    await act(async () => {
      await editor.openBytes(
        'Readme.md',
        new TextEncoder().encode('# Hello YuzuOS\n\n```ts\nconst x = 1;\n```'),
      );
    });
    part('editor-code-surface');
    part('editor-markdown-preview');
    part('code-highlight');

    // Open Find & Replace bar
    act(() => editor.openFind(true));
    part('editor-find-bar');
  });
});
