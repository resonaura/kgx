/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// From Haus `apps/desktop/src/electron/main/host-platform.ts`.

import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { dialog, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron';
import type { NativeContextMenuOption, PickedTextFile, PickTextFileOptions } from './shared.js';

const MAX_PICKED_TEXT_FALLBACK_BYTES = 1024 * 1024;

function toElectronMenuTemplate(
  items: readonly NativeContextMenuOption[],
  finish: (id: string | null) => void,
): MenuItemConstructorOptions[] {
  return items.slice(0, 64).map((item) => {
    if (item.type === 'separator') return { type: 'separator' };
    if (item.type === 'submenu' && item.items?.length) {
      return {
        type: 'submenu',
        label: String(item.label ?? ''),
        enabled: item.enabled !== false,
        submenu: toElectronMenuTemplate(item.items, finish),
      };
    }
    return {
      type: 'normal',
      label: String(item.label ?? ''),
      enabled: item.enabled !== false,
      click: () => finish(item.id ?? null),
    };
  });
}

/** Pops a native menu; resolves with the chosen item's id, or null when dismissed. */
export async function showNativeContextMenu(
  window: BrowserWindow | undefined,
  items: readonly NativeContextMenuOption[],
): Promise<string | null> {
  if (!window || window.isDestroyed() || items.length === 0) return null;
  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (id: string | null) => {
      if (settled) return;
      settled = true;
      resolve(id);
    };
    const menu = Menu.buildFromTemplate(toElectronMenuTemplate(items, finish));
    menu.popup({ window, callback: () => finish(null) });
  });
}

/** Native open dialog for one UTF-8 text file, refusing files over `maxBytes` (default 1 MiB). */
export async function pickNativeTextFile(
  window: BrowserWindow | undefined,
  options?: Partial<PickTextFileOptions>,
): Promise<PickedTextFile | null> {
  if (!window || window.isDestroyed()) return null;
  const result = await dialog.showOpenDialog(window, {
    title: options?.prompt ?? 'Open file',
    properties: ['openFile'],
  });
  const target = result.canceled ? undefined : result.filePaths[0];
  if (!target) return null;
  const maxBytes = options?.maxBytes ?? MAX_PICKED_TEXT_FALLBACK_BYTES;
  const tooLarge = () => new Error(options?.maxBytesError ?? 'Selected file is too large.');
  // Refuse by size before reading; re-check the bytes in case the file grew in between.
  if ((await stat(target)).size > maxBytes) throw tooLarge();
  const raw = await readFile(target);
  if (raw.byteLength > maxBytes) throw tooLarge();
  return { name: basename(target), text: raw.toString('utf8'), byteLength: raw.byteLength };
}
