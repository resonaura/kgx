/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  CodeEditor,
  DOC_HIGHLIGHTS,
  FlowchartDiagram,
  KgxUiProvider,
  MarkdownEditor,
  MarkdownPreview,
  ScrollSyncController,
  docHighlightColor,
  resolveDiagramGraph,
  writeViewportScrollTop,
  type ScrollableHandle,
} from '../src/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Simulates a strict KazumiGX WASM `KgxScrollHandle`: getter-only `scrollTop`, no DOM rects. */
function createWasmScrollHandle(
  clientHeight: number,
  scrollHeight: number,
): {
  readonly handle: ScrollableHandle;
  readonly setTop: (top: number) => void;
  readonly getTop: () => number;
  readonly scrollToCalls: number[];
} {
  let currentTop = 0;
  const scrollToCalls: number[] = [];
  const listeners = new Set<() => void>();
  const handle: ScrollableHandle = {
    get scrollTop(): number {
      return currentTop;
    },
    get clientHeight(): number {
      return clientHeight;
    },
    get scrollHeight(): number {
      return scrollHeight;
    },
    scrollTo: (opts) => {
      if (typeof opts.top === 'number') {
        currentTop = Math.max(0, Math.min(scrollHeight - clientHeight, opts.top));
        scrollToCalls.push(currentTop);
      }
    },
    observeContent: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    handle,
    setTop: (top) => {
      currentTop = top;
    },
    getTop: () => currentTop,
    scrollToCalls,
  };
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  vi.useRealTimers();
});

function mount(element: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(<KgxUiProvider design={mizu}>{element}</KgxUiProvider>));
  return container;
}

describe('@kgx/ui classic editor components & WASM scroll sync', () => {
  it('writes scroll offsets cleanly onto getter-only WASM KgxScrollHandle without throwing', () => {
    const wasm = createWasmScrollHandle(400, 1600);
    // Assigning scrollTop directly throws in strict mode on WASM KgxScrollHandle:
    expect(() => {
      wasm.handle.scrollTop = 120;
    }).toThrow(TypeError);

    // writeViewportScrollTop prefers scrollTo({ top, behavior: 'auto' }) and succeeds cleanly:
    writeViewportScrollTop(wasm.handle, 240);
    expect(wasm.getTop()).toBe(240);
    expect(wasm.scrollToCalls).toEqual([240]);
  });

  it('synchronizes scroll bidirectionally in WASM mode via onLayout block heights (no DOM rects)', () => {
    vi.useFakeTimers();
    const rafStub = vi
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback): number => {
        cb(16);
        return 1;
      });
    try {
      const editor = createWasmScrollHandle(400, 2000);
      const preview = createWasmScrollHandle(400, 2400);
      const sync = new ScrollSyncController();
      sync.setLineCount(100);
      sync.setEditorViewport(editor.handle);
      sync.setPreviewViewport(preview.handle);
      sync.setEditorContentHeight(2000);
      sync.setPreviewContentHeight(2400);

      // Report 10 blocks via KGX onLayout (no getBoundingClientRect anywhere!)
      for (let i = 0; i < 10; i += 1) {
        sync.reportBlockLayout(`b-${i}`, i * 10 + 1, i * 10 + 10, 220);
      }
      expect(sync.snapshotEntries().length).toBe(10);

      // Editor -> Preview scroll sync:
      editor.setTop(800); // ~line 41 (block 4)
      sync.onEditorScroll();
      expect(preview.getTop()).toBeGreaterThan(200);
      expect(preview.scrollToCalls.length).toBeGreaterThan(0);

      // Clear directional lock timer and verify Preview -> Editor sync:
      vi.advanceTimersByTime(150);
      preview.setTop(1400);
      sync.onPreviewScroll();
      expect(editor.scrollToCalls.length).toBeGreaterThan(0);
      expect(editor.getTop()).toBeGreaterThan(900);

      // Jump directly to line 85 in preview:
      vi.advanceTimersByTime(150);
      sync.scrollPaneToLine(85, 'preview');
      expect(preview.getTop()).toBeGreaterThan(1500);

      sync.dispose();
    } finally {
      rafStub.mockRestore();
    }
  });

  it('uses strict semantic theme tokens for all highlight swatches', () => {
    for (const swatch of DOC_HIGHLIGHTS) {
      const color = docHighlightColor(swatch, 0.35);
      expect(color.kind).toBe('token');
    }
  });

  it('renders MarkdownPreview and toggles interactive checklists cleanly', () => {
    const changes: string[] = [];
    const el = mount(
      <MarkdownPreview
        source={`# Notes Title\n\n- [ ] Ship WASM sync\n- [x] Theme highlights`}
        onChange={(next) => changes.push(next)}
      />,
    );
    expect(el.textContent).toContain('Notes Title');
    expect(el.textContent).toContain('Ship WASM sync');

    const checkboxes = el.querySelectorAll('[role="checkbox"]');
    expect(checkboxes.length).toBe(2);
    act(() => {
      (checkboxes[0] as HTMLElement).click();
    });
    expect(changes.at(-1)).toContain('- [x] Ship WASM sync');
  });

  it('renders reusable MarkdownEditor, CodeEditor, and FlowchartDiagram', () => {
    const graph = resolveDiagramGraph('flowchart LR\n  A["Start"] --> B["Finish"]', 'mermaid');
    expect(graph).not.toBeNull();
    const el = mount(
      <div>
        <MarkdownEditor value={'# Hello\n\nBody text'} onChange={() => undefined} height={360} />
        <CodeEditor value={'const x = 1;'} language="ts" fileName="demo.ts" height={180} />
        {graph ? <FlowchartDiagram graph={graph} /> : null}
      </div>,
    );
    expect(el.textContent).toContain('Split 50/50 · Sync On');
    expect(el.textContent).toContain('demo.ts');
    expect(el.textContent).toContain('Start');
    expect(el.textContent).toContain('Finish');
  });
});
