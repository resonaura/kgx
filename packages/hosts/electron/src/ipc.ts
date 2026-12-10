/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { BrowserWindow, IpcMain, IpcMainEvent, IpcMainInvokeEvent } from 'electron';

type IpcEvent = IpcMainInvokeEvent | IpcMainEvent;
type IpcRegistry = Pick<IpcMain, 'handle' | 'removeHandler' | 'on' | 'removeListener'>;

/**
 * IPC for one window. Handlers run only for messages whose sender is that window's
 * `webContents`; anything else is refused (invoke) or dropped (send). From Haus's
 * `ElectronHostController`.
 */
export class ElectronIpcRouter {
  private window?: BrowserWindow;
  private readonly handled: string[] = [];
  private readonly disposers: (() => void)[] = [];

  constructor(private readonly ipc: IpcRegistry) {}

  attach(window: BrowserWindow): void {
    this.window = window;
  }

  isAuthorized(event: IpcEvent): boolean {
    const win = this.window;
    return Boolean(win && !win.isDestroyed() && event.sender === win.webContents);
  }

  /** Answers `ipcRenderer.invoke(channel, …args)`; arguments are untrusted and must be validated. */
  handle(channel: string, fn: (...args: unknown[]) => unknown): void {
    this.ipc.handle(channel, (event, ...args: unknown[]) => {
      if (!this.isAuthorized(event)) throw new Error('Unauthorized IPC sender.');
      return fn(...args);
    });
    this.handled.push(channel);
  }

  /** Receives `ipcRenderer.send(channel, …args)`; unauthorized messages are dropped. */
  on(channel: string, fn: (...args: unknown[]) => void): void {
    const listener = (event: IpcMainEvent, ...args: unknown[]) => {
      if (this.isAuthorized(event)) fn(...args);
    };
    this.ipc.on(channel, listener);
    this.disposers.push(() => this.ipc.removeListener(channel, listener));
  }

  send(channel: string, payload: unknown): void {
    const win = this.window;
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return;
    win.webContents.send(channel, payload);
  }

  dispose(): void {
    for (const stop of this.disposers.splice(0)) stop();
    for (const channel of this.handled.splice(0)) this.ipc.removeHandler(channel);
    this.window = undefined;
  }
}
