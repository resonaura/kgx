/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

const materials = vi.hoisted(() => ({
  readLinuxWindowControls: vi.fn(async () => ({ enabled: false })),
  watchKiwiControls: vi.fn((_update: (enabled: boolean) => void) => () => undefined),
  start: vi.fn(async () => undefined),
  dispose: vi.fn(),
  applyWindowsRoundedCorners: vi.fn(() => true),
  applyWindowsAcrylicFallback: vi.fn(() => true),
  suspendWindowsAcrylic: vi.fn(),
}));

vi.mock('electron', async () => (await import('./fake.js')).electron);
vi.mock('@kazumigx/platform-materials/linux', () => ({
  LinuxShellMaterial: class {
    start = materials.start;
    dispose = materials.dispose;
  },
  readLinuxWindowControls: materials.readLinuxWindowControls,
  watchKiwiControls: materials.watchKiwiControls,
}));
vi.mock('@kazumigx/platform-materials/windows', () => ({
  applyWindowsRoundedCorners: materials.applyWindowsRoundedCorners,
  applyWindowsAcrylicFallback: materials.applyWindowsAcrylicFallback,
  suspendWindowsAcrylic: materials.suspendWindowsAcrylic,
}));

import { electron, FakeWindow, nativeTheme } from './fake.js';
import { DEFAULT_WINDOW_OPTIONS, resolveWindowOptions } from '../src/types.js';
import { ElectronWindowChromeController } from '../src/window.js';

const realPlatform = process.platform;
function onPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
}

afterEach(() => {
  onPlatform(realPlatform);
  nativeTheme.shouldUseDarkColors = true;
  nativeTheme.removeAllListeners();
  vi.clearAllMocks();
});

describe('window options', () => {
  it('keeps defaults for omitted and undefined fields', () => {
    const resolved = resolveWindowOptions({
      title: 'Atelier',
      bounds: { width: 1200, minHeight: undefined },
      background: { light: '#ffffff' },
    });
    expect(resolved.title).toBe('Atelier');
    expect(resolved.bounds).toEqual({ ...DEFAULT_WINDOW_OPTIONS.bounds, width: 1200 });
    expect(resolved.background).toEqual({ dark: '#0e0e10', light: '#ffffff' });
    expect(resolved.trafficLightPosition).toEqual({ x: 16, y: 17 });
  });
});

describe('ElectronWindowChromeController', () => {
  it('builds a secure, app-titled window on Linux', async () => {
    onPlatform('linux');
    nativeTheme.shouldUseDarkColors = false;
    const chrome = new ElectronWindowChromeController({
      title: 'Atelier',
      bounds: { width: 1000 },
    });
    const options = await chrome.prepareWindowOptions('/preload.cjs');
    expect(options).toMatchObject({
      title: 'Atelier',
      width: 1000,
      height: 1000,
      minWidth: 900,
      backgroundColor: '#f6f5f1',
      show: false,
      webPreferences: {
        preload: '/preload.cjs',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    });
    expect(options.frame).toBeUndefined();
  });

  it('uses vibrancy and inset traffic lights on macOS unless transparency is reduced', async () => {
    onPlatform('darwin');
    const chrome = new ElectronWindowChromeController({ trafficLightPosition: { x: 20, y: 20 } });
    const glass = await chrome.prepareWindowOptions('/p');
    expect(glass).toMatchObject({
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 20, y: 20 },
      transparent: true,
      vibrancy: 'under-window',
    });
    expect(chrome.getSnapshot()).toMatchObject({ material: 'vibrancy', controls: 'native-left' });

    electron.systemPreferences.getUserDefault.mockReturnValue(true);
    const opaque = await new ElectronWindowChromeController().prepareWindowOptions('/p');
    expect(opaque.vibrancy).toBeUndefined();
    expect(opaque.backgroundColor).toBe('#0e0e10');
    electron.systemPreferences.getUserDefault.mockReturnValue(false);
  });

  it('draws its own frame with acrylic on Windows, and drops the material if DWM refuses', async () => {
    onPlatform('win32');
    Object.assign(process, { getSystemVersion: () => '10.0.19045' });
    const chrome = new ElectronWindowChromeController();
    expect(await chrome.prepareWindowOptions('/p')).toMatchObject({ frame: false });
    materials.applyWindowsAcrylicFallback.mockReturnValueOnce(false);
    const window = new FakeWindow();
    chrome.attach(window as never);
    expect(materials.applyWindowsAcrylicFallback).toHaveBeenCalledWith(
      window,
      '10.0.19045',
      undefined,
      true,
    );
    expect(chrome.getSnapshot()).toMatchObject({ material: 'none', controls: 'custom-right' });
    chrome.suspendForRecovery();
    expect(materials.suspendWindowsAcrylic).toHaveBeenCalledWith(window);
  });

  it('follows Linux traffic-light controls and stops watching when the window closes', async () => {
    onPlatform('linux');
    materials.readLinuxWindowControls.mockResolvedValueOnce({ enabled: true });
    const stopWatch = vi.fn();
    materials.watchKiwiControls.mockReturnValueOnce(stopWatch);
    const chrome = new ElectronWindowChromeController();
    await chrome.prepareWindowOptions('/p');
    const window = new FakeWindow();
    chrome.attach(window as never);
    expect(chrome.getSnapshot()).toMatchObject({ controls: 'traffic-left', trafficLights: true });

    const seen = vi.fn();
    chrome.subscribe(seen);
    const update = materials.watchKiwiControls.mock.calls[0]?.[0];
    update?.(false);
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ controls: 'none' }));

    window.emit('closed');
    expect(stopWatch).toHaveBeenCalled();
    expect(materials.dispose).toHaveBeenCalled();
    expect(nativeTheme.listenerCount('updated')).toBe(0);
  });

  it('performs window actions and ignores them once the window is destroyed', () => {
    const chrome = new ElectronWindowChromeController();
    const window = new FakeWindow();
    chrome.attach(window as never);
    chrome.perform('maximize');
    expect(window.maximized).toBe(true);
    chrome.perform('maximize');
    expect(window.maximized).toBe(false);
    chrome.perform('fullscreen');
    expect(window.fullscreen).toBe(true);
    window.destroyed = true;
    chrome.perform('close');
    expect(window.close).not.toHaveBeenCalled();
  });
});
