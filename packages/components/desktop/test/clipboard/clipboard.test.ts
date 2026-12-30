/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  buildClipboardPreview,
  createClipboardHistoryPort,
  type ClipboardHistoryEntry,
} from '../../src/clipboard/index.js';
import { DEFAULT_SHORTCUTS } from '../../src/shortcuts/defaults.js';

describe('ClipboardHistoryPort', () => {
  it('records text, files, and images, deduplicates repeats, and preserves pins across clear', () => {
    let saved: string | null = null;
    const written: ClipboardHistoryEntry[] = [];
    const port = createClipboardHistoryPort({
      store: { load: () => saved, save: (raw) => void (saved = raw) },
      onWrite: (entry) => written.push(entry),
      maxEntries: 5,
    });

    port.record({ kind: 'text', text: 'Hello world', sourceApp: 'Notes', createdAt: 100 });
    port.record({
      kind: 'files',
      files: ['/home/resonaura/a.txt', '/home/resonaura/b.png'],
      sourceApp: 'Files',
      createdAt: 200,
    });
    port.record({
      kind: 'image',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      sourceApp: 'Screenshot',
      createdAt: 300,
    });
    // Repeat text bumps it to the top without creating a duplicate.
    port.record({ kind: 'text', text: 'Hello world', createdAt: 400 });

    const entries = port.state().entries;
    expect(entries).toHaveLength(3);
    expect(entries[0]?.kind).toBe('text');
    expect(entries[0]?.sourceApp).toBe('Notes');
    expect(entries[1]?.kind).toBe('image');
    expect(entries[2]?.preview).toBe('2 files: a.txt, b.png');

    // Pin the file list, paste the image, then clear unpinned items.
    const filesId = entries[2]!.id;
    const imageId = entries[1]!.id;
    port.togglePin(filesId);
    port.paste(imageId);
    expect(written).toHaveLength(1);
    expect(written[0]?.id).toBe(imageId);

    port.clear(true);
    expect(port.state().entries).toHaveLength(1);
    expect(port.state().entries[0]?.id).toBe(filesId);

    // Reloading from persistence preserves pinned entries.
    const reloaded = createClipboardHistoryPort({
      store: { load: () => saved, save: vi.fn() },
    });
    expect(reloaded.state().entries).toHaveLength(1);
    expect(reloaded.state().entries[0]?.files).toEqual([
      '/home/resonaura/a.txt',
      '/home/resonaura/b.png',
    ]);
  });

  it('builds concise previews and registers Shift+Cmd+V shortcut by default', () => {
    expect(buildClipboardPreview({ kind: 'files', files: ['/tmp/photo.jpg'] })).toBe('photo.jpg');
    expect(
      buildClipboardPreview({
        kind: 'files',
        files: ['/a/1', '/a/2', '/a/3', '/a/4'],
      }),
    ).toBe('4 files: 1, 2, 3 +1');
    const shortcut = DEFAULT_SHORTCUTS.find((s) => s.id === 'clipboard-history');
    expect(shortcut?.defaultAccelerator).toBe('shift-super-v');
  });
});
