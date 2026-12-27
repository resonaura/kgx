/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { createMemoryFileSystem, KgxUiProvider } from '@kgx/ui';
import { createFileDialogs, Desktop } from '../src/index.js';
import {
  createMockSystem,
  createVfsEditorHost,
  createVfsFontPicker,
  createVfsWallpaperHost,
  type VfsBytes,
} from '../src/mocks/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function createFixture() {
  const bytes = new Map<string, Uint8Array>([
    ['/home/yuzu/Documents/Guide.md', new TextEncoder().encode('# Hello YuzuOS\n')],
    ['/home/yuzu/Downloads/Custom.ttf', new Uint8Array([0, 1, 0, 0, 0, 1])],
    ['/home/yuzu/Pictures/Sunset.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])],
  ]);
  const io: VfsBytes = {
    read: async (path) => {
      const data = bytes.get(path);
      if (!data) throw new Error(`Missing ${path}`);
      return data;
    },
    write: async (path, data) => {
      bytes.set(path, data.slice());
    },
  };
  const disk = createMemoryFileSystem({
    id: '/home/yuzu',
    name: 'Home',
    children: [
      {
        id: '/home/yuzu/Documents',
        name: 'Documents',
        children: [{ id: '/home/yuzu/Documents/Guide.md', name: 'Guide.md', size: 15 }],
      },
      {
        id: '/home/yuzu/Downloads',
        name: 'Downloads',
        children: [{ id: '/home/yuzu/Downloads/Custom.ttf', name: 'Custom.ttf', size: 6 }],
      },
      {
        id: '/home/yuzu/Pictures',
        name: 'Pictures',
        children: [{ id: '/home/yuzu/Pictures/Sunset.png', name: 'Sunset.png', size: 8 }],
      },
    ],
  });
  const places = [
    {
      title: 'Favorites',
      items: [
        { id: '/home/yuzu/Documents', label: 'Documents', icon: 'file' as const },
        { id: '/home/yuzu/Downloads', label: 'Downloads', icon: 'download' as const },
        { id: '/home/yuzu/Pictures', label: 'Pictures', icon: 'image' as const },
      ],
    },
  ];
  const dialogs = createFileDialogs({ disk, places, home: '/home/yuzu' });
  return { bytes, io, disk, places, dialogs };
}

const findButton = (label: string): HTMLButtonElement => {
  const match = [...document.querySelectorAll('button')].find(
    (el) => el.getAttribute('aria-label') === label || el.textContent?.trim() === label,
  );
  if (!match) throw new Error(`Missing button "${label}"`);
  return match;
};

const clickButton = (label: string) =>
  act(async () => {
    findButton(label).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

describe('unified macOS YuzuOS VFS file dialogs', () => {
  it('opens a VFS file through SystemFileDialog without browser file inputs', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    const { io, dialogs } = createFixture();
    const system = createMockSystem({ content: () => null, dialogs });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <KgxUiProvider design={mizu} mode="dark" viewport={{ reducedMotion: true }}>
          <Desktop
            ports={system.ports}
            screens={[{ id: 'main', frame: { x: 0, y: 0, width: 1280, height: 800 }, scale: 1 }]}
          />
        </KgxUiProvider>,
      );
    });
    cleanup.push(() => act(() => root.unmount()));

    const editorHost = createVfsEditorHost(dialogs, io);
    expect(editorHost.systemDialogs).toBe(true);

    let openedPromise: ReturnType<typeof editorHost.open> | undefined;
    await act(async () => {
      openedPromise = editorHost.open();
    });

    // Centered macOS folder popup shows the Documents folder.
    expect(findButton('Current folder: Documents')).toBeTruthy();
    await clickButton('Guide.md');
    await clickButton('Open');

    const opened = await openedPromise;
    expect(opened).toHaveLength(1);
    expect(opened?.[0]?.path).toBe('/home/yuzu/Documents/Guide.md');
    expect(new TextDecoder().decode(opened?.[0]?.bytes)).toBe('# Hello YuzuOS\n');
  });

  it('routes Fonts and Wallpaper photo/folder pickers through VFS FileDialogsPort', async () => {
    const { io, dialogs } = createFixture();
    const fontPicker = createVfsFontPicker(dialogs, io);
    const wallpaperHost = createVfsWallpaperHost(dialogs, io);

    const fontPromise = fontPicker({ emoji: false });
    expect(dialogs.state()?.purpose).toBe('open');
    expect(dialogs.state()?.folder).toBe('/home/yuzu/Downloads');
    dialogs.respond(['/home/yuzu/Downloads/Custom.ttf']);
    const pickedFonts = await fontPromise;
    expect(pickedFonts).toHaveLength(1);
    expect(pickedFonts[0]?.name).toBe('Custom.ttf');
    expect(pickedFonts[0]?.bytes.byteLength).toBe(6);

    const folderPromise = wallpaperHost.pickFolder?.();
    expect(dialogs.state()?.purpose).toBe('folder');
    expect(dialogs.state()?.folder).toBe('/home/yuzu/Pictures');
    dialogs.respond(['/home/yuzu/Pictures']);
    expect(await folderPromise).toBe('/home/yuzu/Pictures');

    const savePromise = createVfsEditorHost(dialogs, io).save(
      'Notes.md',
      new TextEncoder().encode('saved'),
      'text/markdown',
    );
    expect(dialogs.state()?.purpose).toBe('save');
    expect(dialogs.state()?.defaultName).toBe('Notes.md');
    dialogs.respond(['/home/yuzu/Documents/Notes.md']);
    expect(await savePromise).toEqual({ path: '/home/yuzu/Documents/Notes.md' });
    expect(new TextDecoder().decode(await io.read('/home/yuzu/Documents/Notes.md'))).toBe('saved');
  });
});
