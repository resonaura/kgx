/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', async () => (await import('./fake.js')).electron);

import { electron, FakeWindow } from './fake.js';
import {
  guardNavigation,
  isInAppNavigation,
  isSafeExternalUrl,
  openSafeExternalUrl,
} from '../src/navigation.js';
import { pickNativeTextFile, showNativeContextMenu } from '../src/native.js';
import {
  MENU_LIMITS,
  parseMenuItems,
  parsePickTextFileOptions,
  type NativeContextMenuOption,
} from '../src/shared.js';
import { failureReport, validateFailure } from '../src/recovery.js';

afterEach(() => vi.clearAllMocks());

describe('isSafeExternalUrl (Haus cases)', () => {
  it('allows only http and https external URLs', () => {
    expect(isSafeExternalUrl('https://haus.local:8123')).toBe(true);
    expect(isSafeExternalUrl('http://192.168.1.10:4141')).toBe(true);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('data:text/html,hi')).toBe(false);
  });
});

describe('navigation guard', () => {
  const dev = { devServerUrl: 'http://localhost:5173/' };

  it('compares dev-server origins exactly', () => {
    expect(isInAppNavigation('http://localhost:5173/settings', dev)).toBe(true);
    expect(isInAppNavigation('http://localhost:51730/', dev)).toBe(false);
    expect(isInAppNavigation('http://localhost:5173.evil.test/', dev)).toBe(false);
    expect(isInAppNavigation('http://localhost:5173@evil.test/', dev)).toBe(false);
    expect(isInAppNavigation('file:///app/index.html', dev)).toBe(true);
    expect(isInAppNavigation('file:///app/index.html', { allowFileUrls: false })).toBe(false);
    expect(isInAppNavigation('https://example.org', { devServerUrl: 'not a url' })).toBe(false);
    expect(isInAppNavigation('nonsense', dev)).toBe(false);
  });

  it('allows no web origin without a dev server', () => {
    expect(isInAppNavigation('http://localhost:5173/', {})).toBe(false);
    expect(isInAppNavigation('https://example.org/', {})).toBe(false);
    expect(isInAppNavigation('file:///app/renderer/index.html', {})).toBe(true);
  });

  it('denies new windows and sends foreign navigation to the browser', async () => {
    const window = new FakeWindow();
    const onBlocked = vi.fn();
    guardNavigation(window as never, { ...dev, onBlocked });

    const openHandler = window.webContents.setWindowOpenHandler.mock.calls[0]?.[0];
    expect(openHandler?.({ url: 'https://example.org/' })).toEqual({ action: 'deny' });
    expect(electron.shell.openExternal).toHaveBeenCalledWith('https://example.org/');

    const inApp = { preventDefault: vi.fn() };
    window.webContents.emit('will-navigate', inApp, 'http://localhost:5173/next');
    expect(inApp.preventDefault).not.toHaveBeenCalled();

    const foreign = { preventDefault: vi.fn() };
    window.webContents.emit('will-navigate', foreign, 'javascript:alert(1)');
    expect(foreign.preventDefault).toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(onBlocked).toHaveBeenCalledWith('javascript:alert(1)', expect.any(Error)),
    );
    expect(electron.shell.openExternal).toHaveBeenCalledTimes(1);
  });

  it('refuses unsafe schemes before reaching the shell', async () => {
    await expect(openSafeExternalUrl('smb://share/x')).rejects.toThrow('Only http and https');
    expect(electron.shell.openExternal).not.toHaveBeenCalled();
  });
});

describe('context menus', () => {
  it('validates renderer items, capping count, depth and label length', () => {
    const deep = (level: number): unknown => ({
      id: `l${level}`,
      label: 'x'.repeat(300),
      type: 'submenu',
      items: level < 8 ? [deep(level + 1)] : [],
    });
    const [root] = parseMenuItems([deep(1)]);
    let depth = 0;
    for (let node: NativeContextMenuOption | undefined = root; node; node = node.items?.[0]) {
      depth += 1;
    }
    expect(depth).toBe(MENU_LIMITS.depth);
    expect(root?.label).toHaveLength(MENU_LIMITS.label);
    expect(parseMenuItems(Array.from({ length: 100 }, (_, i) => ({ id: i })))).toHaveLength(64);
    expect(() => parseMenuItems([{ type: 'checkbox' }])).toThrow('Invalid menu item type');
    expect(() => parseMenuItems([null])).toThrow('Invalid context menu item');
  });

  it('resolves with the chosen id, or null when dismissed', async () => {
    const window = new FakeWindow();
    const items = parseMenuItems([
      { id: 'rename', label: 'Rename' },
      { id: '', label: '', type: 'separator' },
      { id: 'more', label: 'More', type: 'submenu', items: [{ id: 'delete', label: 'Delete' }] },
    ]);
    const chosen = showNativeContextMenu(window as never, items);
    const menu = electron.Menu.buildFromTemplate.mock.results[0]?.value;
    const template = menu.template as {
      type: string;
      click?: () => void;
      submenu?: { click?: () => void }[];
    }[];
    expect(template.map((item) => item.type)).toEqual(['normal', 'separator', 'submenu']);
    template[2]?.submenu?.[0]?.click?.();
    await expect(chosen).resolves.toBe('delete');

    const dismissed = showNativeContextMenu(window as never, items);
    const popup = electron.Menu.buildFromTemplate.mock.results[1]?.value.popup;
    popup.mock.calls[0]?.[0].callback();
    await expect(dismissed).resolves.toBeNull();
    await expect(showNativeContextMenu(window as never, [])).resolves.toBeNull();
  });
});

describe('text file picker', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('reads the chosen file and refuses one over the limit', async () => {
    dir = await mkdtemp(join(tmpdir(), 'kgx-picker-'));
    const file = join(dir, 'notes.txt');
    await writeFile(file, 'héllo');
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [file] });
    const window = new FakeWindow();
    await expect(pickNativeTextFile(window as never, { prompt: 'Pick' })).resolves.toEqual({
      name: 'notes.txt',
      text: 'héllo',
      byteLength: 6,
    });
    expect(electron.dialog.showOpenDialog).toHaveBeenCalledWith(window, {
      title: 'Pick',
      properties: ['openFile'],
    });
    await expect(
      pickNativeTextFile(window as never, { maxBytes: 5, maxBytesError: 'Too big' }),
    ).rejects.toThrow('Too big');
    // Refused by size before any read: an unreadable oversized file reports the limit, not EACCES.
    const locked = join(dir, 'locked.txt');
    await writeFile(locked, 'x'.repeat(64));
    await chmod(locked, 0o000);
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [locked] });
    await expect(
      pickNativeTextFile(window as never, { maxBytes: 8, maxBytesError: 'Too big' }),
    ).rejects.toThrow('Too big');
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    await expect(pickNativeTextFile(window as never)).resolves.toBeNull();
  });

  it('validates picker options from the renderer', () => {
    expect(parsePickTextFileOptions(undefined)).toEqual({});
    expect(parsePickTextFileOptions({ prompt: 'p', maxBytes: 10 })).toEqual({
      prompt: 'p',
      maxBytes: 10,
    });
    expect(() => parsePickTextFileOptions({ maxBytes: -1 })).toThrow('Invalid file size limit');
    expect(() => parsePickTextFileOptions({ maxBytes: 1.5 })).toThrow('Invalid file size limit');
    expect(() => parsePickTextFileOptions('x')).toThrow('Invalid file picker options');
  });
});

describe('failure reports', () => {
  it('keep only a kind, a standard error name and a hash reference', () => {
    const report = failureReport('render', new TypeError('token=abc at /Users/me/secret'));
    expect(report).toEqual({
      kind: 'render',
      name: 'TypeError',
      reference: expect.stringMatching(/^[a-f0-9]{8}$/),
    });
    expect(JSON.stringify(report)).not.toContain('secret');
    expect(failureReport('main', Object.assign(new Error(), { name: 'HomeLeak' })).name).toBe(
      'Error',
    );
    expect(() => validateFailure({ kind: 'nope' })).toThrow('Invalid failure report.');
    expect(() => validateFailure(null)).toThrow('Invalid failure report.');
  });
});
