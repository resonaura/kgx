/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import type { ClipboardService } from '../port/services.js';
import { unavailableClipboard } from '../port/unavailable.js';
import type { WebEnvironment } from './browser.js';

export function webClipboard(
  env: WebEnvironment,
  platform: PlatformInfo,
  live: () => void,
): ClipboardService {
  const api = env.clipboard;
  if (!env.secureContext)
    return unavailableClipboard(platform, 'clipboard requires a secure browser context');
  if (typeof api?.read !== 'function' || typeof api.writeText !== 'function')
    return unavailableClipboard(platform, 'this browser has no complete Clipboard read/write API');
  return {
    support: { supported: true },
    async readText() {
      live();
      const items = await api.read();
      live();
      const text = items.find((item) => item.types.includes('text/plain'));
      if (!text) return null;
      const blob = await text.getType('text/plain');
      const value = await blob.text();
      live();
      return value;
    },
    async writeText(text) {
      live();
      await api.writeText(text);
      live();
    },
  };
}
