// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { expect, it, vi } from 'vitest';
import { Slides } from '../../src/view/slides.js';
import { DesktopShell } from '../../src/index.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { createOwnFiles } from '../../src/mocks/files.js';
import { browserItems } from '../../src/mocks/guests/items.js';
import { DESK, readDesk } from '../../src/system/desk.js';
import { ShellProvider } from '../../src/view/context.js';
import { DesktopGrid } from '../../src/view/items/grid.js';
import { visibleEntries, type DesktopEntry } from '../../src/view/items/list.js';
import { screen } from '../fixtures/screen.js';

it('preserves defaults across old settings, validates size and separates volume kinds', () => {
  const entries = ['drive', 'external', 'network', 'file', 'folder', '.secret'].map(
    (name, i): DesktopEntry => ({
      id: name,
      name,
      kind: (['drive', 'external', 'network', 'file', 'folder'] as const)[i] ?? 'file',
      open: async () => {},
    }),
  );
  expect(visibleEntries(entries, readDesk({ showFiles: 'no', iconSize: NaN }, DESK))).toEqual(
    entries.slice(0, 5),
  );
  const wishes = readDesk(
    { showDrives: false, showServers: false, showFiles: false, iconSize: 300 },
    DESK,
  );
  expect(wishes.iconSize).toBe(96);
  expect(visibleEntries(entries, wishes)).toEqual([entries[1]]);
  expect(readDesk(JSON.parse(JSON.stringify(wishes)), DESK)).toEqual(wishes);
});

it('lists and opens the same live files as Files on the desktop', async () => {
  const frame = {
    id: 'one',
    frame: { x: 0, y: 0, width: 1440, height: 900 },
    insets: { top: 30, bottom: 80, left: 0, right: 0 },
    scale: 2,
  };
  const open = vi.fn();
  const files = createOwnFiles(open);
  const port = browserItems(files, () => open('files'));
  const shell = new DesktopShell(
    createMockSystem({ content: () => null, startMs: 0 }).ports,
    [frame],
    { desk: DESK },
  );
  const page = screen(
    <ShellProvider value={shell}>
      <DesktopGrid port={port} screen={frame} />
    </ShellProvider>,
  );
  try {
    await React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
    const disk = page.named('Yuzu HD');
    const file = page.named('To Do.txt');
    expect(disk.parentElement?.style.left).toBe('1318px');
    expect(disk.parentElement?.style.top).toBe('38px');
    expect(file.parentElement?.style.top).toBe('150px');
    expect(disk.style.gap).toBe('9px');
    expect(page.all('[data-kgx-kind="desktop-art"]')[0]?.style.width).toBe('56px');
    page.key(file, ' ');
    await React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    const dialog = page.named(/Quick View: To Do.txt/);
    expect(page.root.textContent).toContain('Water the yuzu');
    page.key(dialog, ' ');
    expect(page.all('[data-kgx-kind="quick-view"]')).toHaveLength(0);
    page.key(disk, 'Enter');
    expect(open).toHaveBeenCalledWith('files');
    page.key(page.named('To Do.txt'), 'Enter');
    await React.act(async () => {
      await Promise.resolve();
    });
    expect(open).toHaveBeenCalledWith('editor', 'Desktop/To Do.txt');
  } finally {
    page.close();
  }
});

it('selects by marquee in both directions and keeps drives out of file commands', async () => {
  const frame = {
    id: 'one',
    frame: { x: 0, y: 0, width: 1440, height: 900 },
    insets: { top: 30, bottom: 80, left: 0, right: 0 },
    scale: 2,
  };
  const files = createOwnFiles(vi.fn());
  const port = browserItems(files, vi.fn());
  const actions = port.actions;
  if (!actions) throw new Error('memory disk is not writable');
  const copy = vi.spyOn(actions, 'copy');
  const shell = new DesktopShell(
    createMockSystem({ content: () => null, startMs: 0 }).ports,
    [frame],
    { desk: DESK },
  );
  const page = screen(
    <ShellProvider value={shell}>
      <DesktopGrid port={port} screen={frame} slides={new Slides(shell)} />
    </ShellProvider>,
  );
  const wait = () =>
    React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 140));
    });
  try {
    await wait();
    const ground = page.all('[data-kgx-kind="desktop-ground"]')[0];
    if (!ground) throw new Error('missing desktop');
    for (const reverse of [true, false]) {
      page.pointer(ground, 'pointerdown', reverse ? 1420 : 1190, reverse ? 248 : 154, {
        buttons: 1,
      });
      page.pointer(ground, 'pointermove', reverse ? 1190 : 1420, reverse ? 154 : 248, {
        buttons: 1,
      });
      expect(page.all('[data-kgx-kind="desktop-marquee"]')).toHaveLength(1);
      expect(page.named('To Do.txt').getAttribute('aria-pressed')).toBe('true');
      expect(page.named('Yuzu HD').getAttribute('aria-pressed')).toBe('false');
      page.pointer(ground, 'pointerup', reverse ? 1190 : 1420, reverse ? 154 : 248);
      expect(page.all('[data-kgx-kind="desktop-marquee"]')).toHaveLength(0);
    }
    page.key(ground, 'a', { metaKey: true });
    expect(page.named('Yuzu HD').getAttribute('aria-pressed')).toBe('true');
    page.key(ground, 'c', { metaKey: true });
    expect(copy).toHaveBeenCalledWith(['Desktop/To Do.txt']);
    page.key(ground, 'v', { metaKey: true });
    await wait();
    expect(
      (await port.list(new AbortController().signal)).filter((item) => item.kind === 'file'),
    ).toHaveLength(2);
    page.key(ground, 'a', { metaKey: true });
    page.key(ground, 'Backspace', { metaKey: true });
    await wait();
    expect((await port.list(new AbortController().signal)).map((item) => item.kind)).toEqual([
      'drive',
    ]);
  } finally {
    page.close();
  }
});
