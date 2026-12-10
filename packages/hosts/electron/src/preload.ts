/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// Preload entry: bundle it into the window's preload script (sandboxed preloads cannot load
// packages at runtime).

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { hostChannels, type ElectronHostBridge, type HostChannels } from './shared.js';

export function subscribeIpc<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

export function createHostBridge(channels: HostChannels = hostChannels()): ElectronHostBridge {
  const c = channels;
  return {
    platform: process.platform,
    getWindowChrome: () => ipcRenderer.invoke(c.windowChrome),
    onWindowChrome: (listener) => subscribeIpc(c.windowChromeChanged, listener),
    windowAction: (action) => ipcRenderer.invoke(c.windowAction, action),
    openExternal: (url) => ipcRenderer.invoke(c.openExternal, url),
    showContextMenu: (items) => ipcRenderer.invoke(c.showContextMenu, items),
    pickTextFile: (options) => ipcRenderer.invoke(c.pickTextFile, options),
    reportFailure: (report) => ipcRenderer.invoke(c.reportFailure, report),
    getRecovery: () => ipcRenderer.invoke(c.getRecovery),
    recoveryAction: (action) => ipcRenderer.invoke(c.recoveryAction, action),
  };
}

/** Exposes `createHostBridge(channels)` to the page as `window[key]`. */
export function exposeHostBridge(key = 'kgx', channels?: HostChannels): void {
  contextBridge.exposeInMainWorld(key, createHostBridge(channels));
}
