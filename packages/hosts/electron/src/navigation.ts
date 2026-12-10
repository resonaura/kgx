/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { shell, type BrowserWindow } from 'electron';

export function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function openSafeExternalUrl(raw: string): Promise<void> {
  if (!isSafeExternalUrl(raw))
    throw new Error('Only http and https links can be opened externally.');
  await shell.openExternal(raw);
}

export interface NavigationPolicy {
  /** Dev-server URL whose origin may load in the window (e.g. `ELECTRON_RENDERER_URL`). */
  readonly devServerUrl?: string;
  /** Whether packaged `file:` pages may load; defaults to true. */
  readonly allowFileUrls?: boolean;
  /** Called with a link that was kept out of the window and could not be opened externally. */
  readonly onBlocked?: (url: string, error: unknown) => void;
}

/**
 * Whether `target` may replace the window's page. Origins are compared exactly, so
 * `http://localhost:51730` is not mistaken for a dev server on port `5173`.
 */
export function isInAppNavigation(target: string, policy: NavigationPolicy): boolean {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return false;
  }
  if (policy.devServerUrl) {
    try {
      if (url.origin === new URL(policy.devServerUrl).origin) return true;
    } catch {
      /* An invalid dev-server URL allows nothing. */
    }
  }
  return url.protocol === 'file:' && policy.allowFileUrls !== false;
}

/** Denies new windows and foreign navigation; http(s) links open in the system browser instead. */
export function guardNavigation(window: BrowserWindow, policy: NavigationPolicy = {}): void {
  const external = (url: string) => {
    openSafeExternalUrl(url).catch((error: unknown) => policy.onBlocked?.(url, error));
  };
  window.webContents.setWindowOpenHandler(({ url }) => {
    external(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (isInAppNavigation(url, policy)) return;
    event.preventDefault();
    external(url);
  });
}
