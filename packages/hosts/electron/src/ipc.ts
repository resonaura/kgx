/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { BrowserWindow, IpcMain, IpcMainEvent, IpcMainInvokeEvent } from 'electron';

type IpcEvent = IpcMainInvokeEvent | IpcMainEvent;
type IpcRegistry = Pick<IpcMain, 'handle' | 'removeHandler' | 'on' | 'removeListener'>;

/**
 * IPC for one window. Handlers run only for messages whose sender is that window's
 * main frame in its `webContents`; anything else is refused (invoke) or dropped (send). From Haus's
 * `ElectronHostController`.
 */
export class ElectronIpcRouter {
  private window?: BrowserWindow;
  private readonly handled = new Set<() => void>();
  private readonly disposers: (() => void)[] = [];

  constructor(private readonly ipc: IpcRegistry) {}

  attach(window: BrowserWindow): void {
    this.window = window;
  }

  isAuthorized(event: IpcEvent): boolean {
    const win = this.window;
    return Boolean(
      win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame,
    );
  }

  /** Answers `ipcRenderer.invoke(channel, …args)`; arguments are untrusted and must be validated. */
  handle(channel: string, fn: (...args: unknown[]) => unknown): () => void {
    this.ipc.handle(channel, (event, ...args: unknown[]) => {
      if (!this.isAuthorized(event)) throw new Error('Unauthorized IPC sender.');
      return fn(...args);
    });
    const stop = () => {
      if (!this.handled.delete(stop)) return;
      this.ipc.removeHandler(channel);
    };
    this.handled.add(stop);
    return stop;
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
    for (const stop of this.handled) stop();
    this.window = undefined;
  }
}
