/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Compositor, CompositorClipboardWrite, CompositorState } from '@kgx/spaces';
import { describe, expect, it, vi } from 'vitest';
import {
  formatFileUriList,
  openClipboardHistory,
  parseFileUriList,
} from '../../src/services/system/clipboard.js';

describe('Linux clipboard service', () => {
  it('encodes and decodes RFC 2483 text/uri-list with spaces and Cyrillic', () => {
    const paths = ['/home/resonaura/My File #1.pdf', '/home/resonaura/Загрузки/фото.png'];
    const encoded = formatFileUriList(paths);
    expect(encoded).toContain('file:///home/resonaura/My%20File%20%231.pdf');
    expect(parseFileUriList(`# comment\r\nhttps://example.com\r\n${encoded}`)).toEqual(paths);
  });

  it('syncs compositor clipboard snapshots into history and writes selections back', () => {
    const dir = mkdtempSync(join(tmpdir(), 'yuzu-clip-'));
    try {
      let state: CompositorState = { windows: [] };
      const listeners = new Set<() => void>();
      const writes: CompositorClipboardWrite[] = [];
      const compositor = {
        state: () => state,
        subscribe: (fn: () => void) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
        setClipboard: (payload: CompositorClipboardWrite) => writes.push(payload),
        place: vi.fn(),
        resize: vi.fn(),
        focus: vi.fn(),
        blur: vi.fn(),
        maximize: vi.fn(),
        minimize: vi.fn(),
        close: vi.fn(),
        shortcuts: () => () => undefined,
        stop: vi.fn(),
      } satisfies Compositor;

      const { port, stop } = openClipboardHistory({
        compositor,
        env: { XDG_DATA_HOME: dir },
        copy: vi.fn(),
        report: vi.fn(),
      });

      state = {
        windows: [],
        clipboard: {
          sequence: 1,
          kind: 'files',
          files: ['/tmp/doc.pdf'],
          sourceApp: 'org.telegram.desktop',
        },
      };
      for (const fn of listeners) fn();

      expect(port.state().entries).toHaveLength(1);
      const entry = port.state().entries[0]!;
      expect(entry.files).toEqual(['/tmp/doc.pdf']);
      expect(entry.sourceApp).toBe('org.telegram.desktop');

      port.paste(entry.id);
      expect(writes).toEqual([{ files: ['/tmp/doc.pdf'] }]);
      stop();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
