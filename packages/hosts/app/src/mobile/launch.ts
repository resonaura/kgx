/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import { LaunchQueue, type LaunchRequest, type LaunchService } from '../port/lifecycle.js';
import { unavailableLaunch } from '../port/unavailable.js';

/** React Native's `Linking`, passed as is. */
export interface MobileLinking {
  getInitialURL(): Promise<string | null | undefined>;
  addEventListener(type: 'url', handler: (event: { url: string }) => void): { remove(): void };
}

const MAX_URL_LENGTH = 32 * 1024;

/** The OS only routes the app's own schemes and links to it; `file:` URLs are shared files. */
function request(url: string): LaunchRequest | undefined {
  if (typeof url !== 'string' || !url || url.length > MAX_URL_LENGTH) return undefined;
  if (!url.startsWith('file:')) return { kind: 'url', url };
  try {
    return { kind: 'file', path: decodeURIComponent(new URL(url).pathname) };
  } catch {
    // A malformed file URL names no file to open.
    return undefined;
  }
}

export function mobileLaunch(
  linking: MobileLinking | undefined,
  platform: PlatformInfo,
): { readonly service: LaunchService; dispose(): void } {
  if (!linking)
    return {
      service: unavailableLaunch(platform, "pass React Native's Linking as modules.Linking"),
      dispose() {},
    };
  const queue = new LaunchQueue();
  const push = (url: string) => {
    const next = request(url);
    if (next) queue.push(next);
  };
  // The launch URL goes first, so links that arrive while it is read wait behind it.
  let started = false;
  const early: string[] = [];
  const subscription = linking.addEventListener('url', ({ url }) => {
    if (started) push(url);
    else early.push(url);
  });
  linking
    .getInitialURL()
    .then(
      (url) => {
        if (url) push(url);
      },
      (error: unknown) => {
        queueMicrotask(() => {
          throw error;
        });
      },
    )
    .finally(() => {
      started = true;
      for (const url of early.splice(0)) push(url);
    });
  return {
    service: { support: { supported: true }, onOpen: (listener) => queue.subscribe(listener) },
    dispose: () => subscription.remove(),
  };
}
