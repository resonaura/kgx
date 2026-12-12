/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', async () => (await import('./fake.js')).electron);
vi.mock('@kgx/platform-materials/linux', () => ({
  // attach() starts it on Linux, so the mock needs the methods the controller calls.
  LinuxShellMaterial: class {
    start = vi.fn(async () => undefined);
    dispose = vi.fn();
  },
  readLinuxWindowControls: vi.fn(async () => ({ enabled: false })),
  watchKiwiControls: vi.fn(() => () => undefined),
}));

import { electron, FakeWindow, ipcMain, ipcRenderer } from './fake.js';
import { ElectronIpcRouter } from '../src/ipc.js';
import { createHostBridge, exposeHostBridge } from '../src/preload.js';
import { bindHostServices, type RecoveryHandlers } from '../src/services.js';
import { hostChannels, type ElectronHostBridge } from '../src/shared.js';
import { ElectronWindowChromeController } from '../src/window.js';
import type { ElectronWindowChrome } from '../src/types.js';

let window: FakeWindow;
let router: ElectronIpcRouter;
let chrome: ElectronWindowChromeController;
let bridge: ElectronHostBridge;
let recovery: { [K in keyof RecoveryHandlers]: ReturnType<typeof vi.fn> } & RecoveryHandlers;
const rendererListeners = new Map<string, (event: unknown, payload: unknown) => void>();

function connect(prefix?: string) {
  window?.emit('closed');
  const channels = hostChannels(prefix);
  window = new FakeWindow();
  router = new ElectronIpcRouter(ipcMain as never);
  router.attach(window as never);
  chrome = new ElectronWindowChromeController({ title: 'Test' });
  chrome.attach(window as never);
  const reportFailure = vi.fn();
  const getInfo = vi.fn(() => ({ restartRequired: false, diagnostic: 'ok' }));
  const performAction = vi.fn(async () => undefined);
  recovery = { reportFailure, getInfo, performAction };
  bindHostServices(router, window as never, chrome, { channels, recovery });
  // The page's IPC: invokes arrive from this window; main's sends reach its listeners.
  ipcRenderer.invoke.mockImplementation((channel, ...args) =>
    ipcMain.invoke(window.webContents, channel, ...args),
  );
  ipcRenderer.on.mockImplementation(((channel: string, fn: (e: unknown, p: unknown) => void) => {
    rendererListeners.set(channel, fn);
  }) as never);
  window.webContents.send.mockImplementation((channel: string, payload: unknown) =>
    rendererListeners.get(channel)?.(undefined, payload),
  );
  bridge = createHostBridge(channels);
}

beforeEach(() => connect());
afterEach(() => {
  window.emit('closed');
  router.dispose();
  ipcMain.reset();
  rendererListeners.clear();
  vi.clearAllMocks();
});

describe('host bridge', () => {
  it('reads and drives the window through IPC', async () => {
    const snapshot = await bridge.getWindowChrome();
    expect(snapshot).toMatchObject({ fullscreen: false, maximized: false, dark: true });

    const seen: ElectronWindowChrome[] = [];
    bridge.onWindowChrome((next) => seen.push(next));
    await bridge.windowAction('maximize');
    expect(window.maximized).toBe(true);
    window.emit('maximize');
    expect(seen.at(-1)?.maximized).toBe(true);

    await bridge.windowAction('fullscreen');
    window.emit('enter-full-screen');
    expect(seen.at(-1)).toMatchObject({ fullscreen: true, controls: 'none' });
  });

  it('rejects malformed renderer payloads before they reach the window or OS', async () => {
    await expect(bridge.windowAction('destroy' as never)).rejects.toThrow('Invalid window action');
    await expect(bridge.openExternal(42 as never)).rejects.toThrow('Invalid link');
    await expect(bridge.openExternal('file:///etc/passwd')).rejects.toThrow('Only http and https');
    await expect(bridge.recoveryAction('format' as never)).rejects.toThrow(
      'Invalid recovery action',
    );
    await expect(bridge.showContextMenu('menu' as never)).rejects.toThrow('Invalid context menu');
    expect(window.close).not.toHaveBeenCalled();
    expect(electron.shell.openExternal).not.toHaveBeenCalled();
    expect(recovery.performAction).not.toHaveBeenCalled();
  });

  it('opens safe links externally', async () => {
    await bridge.openExternal('https://example.org/docs');
    expect(electron.shell.openExternal).toHaveBeenCalledWith('https://example.org/docs');
  });

  it('sanitizes failure reports and routes recovery actions', async () => {
    await bridge.reportFailure({ kind: 'render', name: 'SecretError', reference: '/home/me' });
    expect(recovery.reportFailure).toHaveBeenCalledWith({
      kind: 'render',
      name: 'Error',
      reference: undefined,
    });
    await expect(bridge.getRecovery()).resolves.toEqual({
      restartRequired: false,
      diagnostic: 'ok',
    });
    await bridge.recoveryAction('reload');
    expect(recovery.performAction).toHaveBeenCalledWith('reload');
  });

  it('refuses invokes from any other webContents', async () => {
    const intruder = new FakeWindow();
    await expect(
      ipcMain.invoke(intruder.webContents, hostChannels().windowAction, 'close'),
    ).rejects.toThrow('Unauthorized IPC sender.');
    expect(window.close).not.toHaveBeenCalled();
  });

  it('refuses subframes and missing frames in the attached webContents', async () => {
    const invoke = ipcMain.handlers.get(hostChannels().windowAction);
    expect(invoke).toBeTypeOf('function');
    for (const senderFrame of [null, undefined, {}]) {
      expect(() => invoke?.({ sender: window.webContents, senderFrame }, 'close')).toThrow(
        'Unauthorized IPC sender.',
      );
    }
    expect(window.close).not.toHaveBeenCalled();
  });

  it('disposes a single handler idempotently without removing later registrations', async () => {
    const stop = router.handle('test:one', () => 1);
    expect(await ipcMain.invoke(window.webContents, 'test:one')).toBe(1);
    stop();
    router.handle('test:one', () => 2);
    stop();
    expect(await ipcMain.invoke(window.webContents, 'test:one')).toBe(2);
  });

  it('removes every handler on dispose', () => {
    expect(ipcMain.handlers.size).toBe(8);
    router.dispose();
    expect(ipcMain.handlers.size).toBe(0);
  });

  it('can reuse the Haus channel names', async () => {
    router.dispose();
    ipcMain.reset();
    connect('haus:el');
    expect([...ipcMain.handlers.keys()].sort()).toEqual(
      [
        'haus:el:context-menu',
        'haus:el:failure',
        'haus:el:open-external',
        'haus:el:pick-text-file',
        'haus:el:recovery',
        'haus:el:recovery-action',
        'haus:el:window-action',
        'haus:el:window-chrome',
      ].sort(),
    );
    await bridge.windowAction('minimize');
    expect(window.minimize).toHaveBeenCalled();
  });

  it('exposes the bridge in the page under the requested key', () => {
    exposeHostBridge('desktop');
    expect(electron.contextBridge.exposeInMainWorld).toHaveBeenCalledWith(
      'desktop',
      expect.objectContaining({ windowAction: expect.any(Function) }),
    );
  });
});
