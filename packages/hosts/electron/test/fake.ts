/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// In-memory stand-ins for the Electron APIs the host uses; tests mock 'electron' with `electron`.

import { EventEmitter } from 'node:events';
import { vi } from 'vitest';

type Fn = (...args: never[]) => unknown;
interface FakeEvent {
  readonly sender: unknown;
}

export class FakeIpcMain {
  readonly handlers = new Map<string, (event: FakeEvent, ...args: unknown[]) => unknown>();
  readonly listeners = new Map<string, Set<(event: FakeEvent, ...args: unknown[]) => void>>();

  handle(channel: string, fn: (event: FakeEvent, ...args: unknown[]) => unknown): void {
    if (this.handlers.has(channel)) throw new Error(`Second handler for ${channel}`);
    this.handlers.set(channel, fn);
  }
  removeHandler(channel: string): void {
    this.handlers.delete(channel);
  }
  on(channel: string, fn: (event: FakeEvent, ...args: unknown[]) => void): this {
    const set = this.listeners.get(channel) ?? new Set();
    set.add(fn);
    this.listeners.set(channel, set);
    return this;
  }
  removeListener(channel: string, fn: (event: FakeEvent, ...args: unknown[]) => void): this {
    this.listeners.get(channel)?.delete(fn);
    return this;
  }
  /** What `ipcRenderer.invoke` does, from `sender`. */
  async invoke(sender: unknown, channel: string, ...args: unknown[]): Promise<unknown> {
    const handler = this.handlers.get(channel);
    if (!handler) throw new Error(`No handler registered for '${channel}'`);
    return handler({ sender }, ...args);
  }
  emit(sender: unknown, channel: string, ...args: unknown[]): void {
    for (const fn of this.listeners.get(channel) ?? []) fn({ sender }, ...args);
  }
  reset(): void {
    this.handlers.clear();
    this.listeners.clear();
  }
}

export class FakeWebContents extends EventEmitter {
  readonly send = vi.fn();
  readonly setWindowOpenHandler = vi.fn<(handler: (details: { url: string }) => unknown) => void>();
  destroyed = false;
  isDestroyed(): boolean {
    return this.destroyed;
  }
}

export class FakeWindow extends EventEmitter {
  readonly webContents = new FakeWebContents();
  destroyed = false;
  fullscreen = false;
  maximized = false;
  readonly close = vi.fn();
  readonly minimize = vi.fn();
  readonly setBackgroundMaterial = vi.fn();
  isDestroyed(): boolean {
    return this.destroyed;
  }
  isFullScreen(): boolean {
    return this.fullscreen;
  }
  isMaximized(): boolean {
    return this.maximized;
  }
  isFocused(): boolean {
    return true;
  }
  setFullScreen(value: boolean): void {
    this.fullscreen = value;
  }
  maximize(): void {
    this.maximized = true;
  }
  unmaximize(): void {
    this.maximized = false;
  }
  getNativeWindowHandle(): Buffer {
    return Buffer.alloc(8);
  }
}

export const ipcMain = new FakeIpcMain();
export const ipcRenderer = {
  invoke: vi.fn<(channel: string, ...args: unknown[]) => Promise<unknown>>(),
  on: vi.fn<Fn>(),
  removeListener: vi.fn<Fn>(),
};
export const nativeTheme = Object.assign(new EventEmitter(), { shouldUseDarkColors: true });

export const electron = {
  ipcMain,
  ipcRenderer,
  nativeTheme,
  shell: { openExternal: vi.fn(async (_url: string) => undefined) },
  systemPreferences: { getUserDefault: vi.fn((_key: string, _type: string): unknown => false) },
  contextBridge: { exposeInMainWorld: vi.fn<(key: string, api: unknown) => void>() },
  Menu: {
    buildFromTemplate: vi.fn((template: unknown) => ({ template, popup: vi.fn() })),
  },
  dialog: { showOpenDialog: vi.fn() },
};
