/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { BrowserWindow } from 'electron';
import type { ElectronIpcRouter } from './ipc.js';
import { openSafeExternalUrl } from './navigation.js';
import { pickNativeTextFile, showNativeContextMenu } from './native.js';
import { validateFailure, type FailureReport, type RecoveryInfo } from './recovery.js';
import {
  hostChannels,
  parseMenuItems,
  parsePickTextFileOptions,
  parseRecoveryAction,
  parseWindowAction,
  type HostChannels,
  type RecoveryAction,
} from './shared.js';
import type { ElectronWindowChromeController } from './window.js';

export interface RecoveryHandlers {
  reportFailure(report: FailureReport): void;
  getInfo(): RecoveryInfo;
  performAction(action: RecoveryAction): Promise<void>;
}

export interface HostServicesOptions {
  readonly channels?: HostChannels;
  /** Omit to leave the recovery channels unregistered. */
  readonly recovery?: RecoveryHandlers;
}

/**
 * Registers the window, link, menu, file and recovery handlers behind `createHostBridge` on
 * `router`, and forwards chrome changes to the page. Returns a function that stops forwarding;
 * `router.dispose()` removes the handlers.
 */
export function bindHostServices(
  router: ElectronIpcRouter,
  window: BrowserWindow,
  chrome: ElectronWindowChromeController,
  options: HostServicesOptions = {},
): () => void {
  const c = options.channels ?? hostChannels();
  router.handle(c.windowChrome, () => chrome.getSnapshot());
  router.handle(c.windowAction, (action) => chrome.perform(parseWindowAction(action)));
  router.handle(c.openExternal, (url) => {
    if (typeof url !== 'string') throw new Error('Invalid link.');
    return openSafeExternalUrl(url);
  });
  router.handle(c.showContextMenu, (items) => showNativeContextMenu(window, parseMenuItems(items)));
  router.handle(c.pickTextFile, (picker) =>
    pickNativeTextFile(window, parsePickTextFileOptions(picker)),
  );
  const recovery = options.recovery;
  if (recovery) {
    router.handle(c.reportFailure, (raw) => recovery.reportFailure(validateFailure(raw)));
    router.handle(c.getRecovery, () => recovery.getInfo());
    router.handle(c.recoveryAction, (action) =>
      recovery.performAction(parseRecoveryAction(action)),
    );
  }
  return chrome.subscribe((snapshot) => router.send(c.windowChromeChanged, snapshot));
}
